import { existsSync } from "node:fs";
import { join } from "node:path";
import express, { type Express } from "express";
import helmet from "helmet";
import type { User } from "../shared/types.js";
import { authRouter, requireUser } from "./auth.js";
import type { Db } from "./db.js";
import { documentsRouter } from "./documents.js";
import { errorHandler, notFound } from "./errors.js";

/** `clientDir` is the built frontend. In development Vite serves the frontend instead. */
export function createApp(db: Db, clientDir?: string): Express {
  const app = express();
  // One proxy (the host's load balancer) sits in front in production. Trusting it gives
  // the real client address for rate limiting and the real scheme for secure cookies.
  app.set("trust proxy", 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          // ProseMirror positions its cursor helpers with inline styles.
          "style-src": ["'self'", "'unsafe-inline'"],
          "font-src": ["'self'"],
          "img-src": ["'self'"],
          "upgrade-insecure-requests": null,
        },
      },
      crossOriginEmbedderPolicy: true,
    }),
  );
  app.use((_req, res, next) => {
    res.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
    next();
  });
  app.use("/api", (_req, res, next) => {
    // Documents are private, so no browser or proxy may keep a copy of an answer.
    res.set("Cache-Control", "no-store");
    next();
  });

  app.get("/api/health", async (_req, res) => {
    await db.query("SELECT 1");
    res.json({ ok: true });
  });
  app.use("/api/auth", authRouter(db));
  app.use("/api/documents", documentsRouter(db));
  app.get("/api/users", requireUser(db), async (_req, res) => {
    const { rows } = await db.query<User>("SELECT id, name, email FROM users ORDER BY name");
    res.json(rows);
  });
  app.use("/api", () => {
    throw notFound("There is nothing at this address.");
  });

  if (clientDir && existsSync(clientDir)) {
    app.use(
      "/assets",
      express.static(join(clientDir, "assets"), { immutable: true, maxAge: "1y" }),
    );
    app.use(express.static(clientDir));
    app.get("/{*path}", (_req, res) => res.sendFile(join(clientDir, "index.html")));
  }

  app.use(errorHandler);
  return app;
}
