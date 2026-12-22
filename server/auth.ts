import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import express, { type Request, type RequestHandler, type Response, Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { User } from "../shared/types.js";
import type { Db } from "./db.js";
import { ApiError } from "./errors.js";

const COOKIE = "ajaia_session";
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const KEY_LENGTH = 32;

const scryptAsync = promisify<string, string, number, Buffer>(scrypt);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = await scryptAsync(password, salt, KEY_LENGTH);
  return `${salt}:${key.toString("hex")}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt = "", key = ""] = stored.split(":");
  const expected = Buffer.from(key, "hex");
  const actual = await scryptAsync(password, salt, KEY_LENGTH);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

const decoyHash = hashPassword(randomBytes(16).toString("hex"));

/** Only a hash of the token is stored, so a leaked database does not leak live sessions. */
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function readToken(req: Request): string | undefined {
  return req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE}=`))
    ?.slice(COOKIE.length + 1);
}

/** The signed-in user. Only call this behind `requireUser`. */
export function currentUser(res: Response): User {
  return res.locals.user as User;
}

export function requireUser(db: Db): RequestHandler {
  return async (req, res, next) => {
    const token = readToken(req);
    const { rows } = token
      ? await db.query<User>(
          `SELECT u.id, u.name, u.email
             FROM sessions s JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = $1 AND s.expires_at > now()`,
          [hashToken(token)],
        )
      : { rows: [] };
    if (!rows[0]) throw new ApiError(401, "unauthenticated", "Please sign in to continue.");
    res.locals.user = rows[0];
    next();
  };
}

const credentials = z.object({
  email: z.string("Enter your email.").trim().toLowerCase().min(1, "Enter your email."),
  password: z.string("Enter your password.").min(1, "Enter your password.").max(200),
});

export function authRouter(db: Db): Router {
  const router = Router();
  router.use(express.json({ limit: "10kb" }));

  const limitFailedLogins = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 30,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(new ApiError(429, "rate_limited", "Too many attempts. Try again in a few minutes.")),
  });

  router.post("/login", limitFailedLogins, async (req, res) => {
    const { email, password } = credentials.parse(req.body);
    const { rows } = await db.query<User & { password_hash: string }>(
      "SELECT id, name, email, password_hash FROM users WHERE email = $1",
      [email],
    );
    const user = rows[0];
    // Unknown emails cost the same work, so response time doesn't reveal who has an account.
    const matches = await verifyPassword(password, user?.password_hash ?? (await decoyHash));
    if (!user || !matches) {
      throw new ApiError(401, "bad_credentials", "That email and password don't match.");
    }

    await db.query("DELETE FROM sessions WHERE expires_at <= now()");
    const token = randomBytes(32).toString("base64url");
    await db.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [
      hashToken(token),
      user.id,
      new Date(Date.now() + SESSION_MS).toISOString(),
    ]);
    res.cookie(COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: req.secure,
      maxAge: SESSION_MS,
    });
    const body: User = { id: user.id, name: user.name, email: user.email };
    res.json(body);
  });

  router.post("/logout", async (req, res) => {
    const token = readToken(req);
    if (token) await db.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
    res.clearCookie(COOKIE);
    res.status(204).end();
  });

  router.get("/me", requireUser(db), (_req, res) => {
    res.json(currentUser(res));
  });

  return router;
}
