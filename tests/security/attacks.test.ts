import { deflateRawSync } from "node:zlib";
import request, { type Agent } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../../server/db";
import { DEMO_PASSWORD } from "../../shared/demo";
import { type App, doc, signIn, startApp } from "../helpers";

/**
 * Penetration tests: each one attempts an attack on the running API and passes when the
 * attack fails. Grouped by the OWASP Top 10 risk they belong to.
 */

let db: Db;
let app: App;
let maya: Agent;
let jonas: Agent;
let sam: Agent;
let mayaDoc: string;

beforeAll(async () => {
  ({ app, db } = await startApp("dist/client"));
  [maya, jonas, sam] = await Promise.all(["maya", "jonas", "sam"].map((name) => signIn(app, name)));
  const { body } = await maya.post("/api/documents").send({ title: "Secret plan" }).expect(201);
  mayaDoc = `/api/documents/${body.id}`;
  await maya.put(`${mayaDoc}/shares/jonas`).send({ role: "viewer" }).expect(200);
});

afterAll(() => db.close());

const upload = (agent: Agent, name: string, data: Buffer) =>
  agent.post("/api/documents/import").attach("file", data, name);

describe("broken access control", () => {
  type Attempt = [method: "get" | "post" | "patch" | "put" | "delete", path: string, body?: object];
  const attempts: Attempt[] = [
    ["get", ""],
    ["patch", "", { title: "Taken over" }],
    ["patch", "", { content: doc("Taken over"), baseVersion: 1 }],
    ["delete", ""],
    ["get", "/shares"],
    ["put", "/shares/sam", { role: "editor" }],
    ["put", "/shares/jonas", { role: "editor" }],
    ["delete", "/shares/jonas"],
    ["get", "/versions"],
    ["get", "/versions/1"],
    ["post", "/versions/1/restore"],
  ];

  it.each(attempts)("a stranger can't %s the document%s", async (method, path, body) => {
    await sam[method](mayaDoc + path)
      .send(body)
      .expect(404);
  });

  it.each(attempts.slice(1))("a viewer can't %s the document%s", async (method, path, body) => {
    await jonas[method](mayaDoc + path)
      .send(body)
      .expect(403);
  });

  it.each(attempts)("someone signed out can't %s the document%s", async (method, path, body) => {
    await request(app)
      [method](mayaDoc + path)
      .send(body)
      .expect(401);
  });

  it("a stranger and someone signed out can't download the document", async () => {
    await sam.get(`${mayaDoc}/export?format=md`).expect(404);
    await request(app).get(`${mayaDoc}/export?format=md`).expect(401);
  });

  it("a version can't be read through another document", async () => {
    const own = (await sam.post("/api/documents").send({ title: "Mine" }).expect(201)).body;
    await maya
      .patch(mayaDoc)
      .send({ content: doc("Secret text"), baseVersion: 1 })
      .expect(200);
    const { version } = (await maya.get(mayaDoc).expect(200)).body;
    await sam.get(`/api/documents/${own.id}/versions/${version}`).expect(404);
    await sam.post(`/api/documents/${own.id}/versions/${version}/restore`).expect(404);
  });

  it("extra fields can't change the owner, the version or the id", async () => {
    const { body } = await sam
      .post("/api/documents")
      .send({ title: "Mine", owner_id: "maya", ownerId: "maya", version: 99, id: "x" })
      .expect(201);
    expect(body).toMatchObject({ version: 1, owner: { id: "sam" } });
  });
});

describe("injection", () => {
  const payloads = [
    "' OR '1'='1",
    "maya'; DROP TABLE documents; --",
    "\\'; SELECT pg_sleep(5); --",
  ];

  it.each(payloads)("SQL in the sign-in form is treated as text: %s", async (payload) => {
    await request(app)
      .post("/api/auth/login")
      .send({ email: `maya@ajaia.test${payload}`, password: payload })
      .expect(401);
  });

  it.each(payloads)("SQL in ids and titles is treated as text: %s", async (payload) => {
    await maya.get(`/api/documents/${encodeURIComponent(payload)}`).expect(404);
    await maya
      .put(`${mayaDoc}/shares/${encodeURIComponent(payload)}`)
      .send({ role: "editor" })
      .expect(404);
    const { body } = await maya.post("/api/documents").send({ title: payload }).expect(201);
    expect(body.title).toBe(payload);
  });

  it("objects in place of strings are refused", async () => {
    await request(app)
      .post("/api/auth/login")
      .send({ email: { $ne: null }, password: { $ne: null } })
      .expect(400);
    await maya
      .patch(mayaDoc)
      .send({ title: { toString: "x" } })
      .expect(400);
  });

  it.each(["\0", "\ud800"])("text the database can't hold is refused, not a crash", async (bad) => {
    const { status } = await maya.post("/api/documents").send({ title: `a${bad}` });
    expect([201, 400]).toContain(status);
    await maya
      .post("/api/documents")
      .set("Content-Type", "application/json")
      .send(JSON.stringify({ content: doc(`a${bad}`) }))
      .expect(400);
  });

  it("a title can't add headers to a download, or a folder to its name", async () => {
    const title = '..\\../x"; filename="evil.exe\r\nSet-Cookie: a=b';
    const { body } = await maya.post("/api/documents").send({ title }).expect(201);
    const { headers } = await maya.get(`/api/documents/${body.id}/export?format=md`).expect(200);
    expect(headers["set-cookie"]).toBeUndefined();
    expect(headers["content-disposition"]).toBe(
      'attachment; filename="x ; filename= evil.exe Set-Cookie a=b.md"',
    );
  });

  it("HTML typed into a document stays text in a Markdown download", async () => {
    const content = doc("<img src=x onerror=alert(1)>");
    const { body } = await maya.post("/api/documents").send({ content }).expect(201);
    const { text } = await maya.get(`/api/documents/${body.id}/export?format=md`).expect(200);
    expect(text).toBe("\\<img src=x onerror=alert(1)>\n");
  });

  it("a __proto__ payload doesn't reach other objects", async () => {
    await maya
      .post("/api/documents")
      .set("Content-Type", "application/json")
      .send('{"title":"x","__proto__":{"access":"owner","polluted":true}}')
      .expect(201);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("scripts in imported files never reach the stored document", async () => {
    const attack = [
      "<script>alert(1)</script>",
      '<img src=x onerror="alert(1)">',
      '<a href="javascript:alert(1)">click</a>',
      "[click](javascript:alert(1))",
      "[click](data:text/html;base64,PHNjcmlwdD4=)",
      '<iframe src="https://evil.example"></iframe><svg onload="alert(1)"></svg>',
    ].join("\n\n");
    const { body } = await upload(maya, "attack.md", Buffer.from(attack)).expect(201);
    expect(JSON.stringify(body.document.content)).not.toMatch(
      /script|onerror|onload|iframe|data:/i,
    );
  });
});

describe("authentication failures", () => {
  it.each(["", "x", "' OR 1=1 --", "a".repeat(5000)])(
    "a forged session is refused: %.20s",
    async (token) => {
      await request(app).get("/api/auth/me").set("Cookie", `ajaia_session=${token}`).expect(401);
    },
  );

  it("an expired session is refused", async () => {
    const agent = await signIn(app, "priya");
    await db.query(
      "UPDATE sessions SET expires_at = now() - interval '1 second' WHERE user_id = 'priya'",
    );
    await agent.get("/api/auth/me").expect(401);
  });

  it("the session cookie is hidden from scripts, not sent cross-site, and secure over HTTPS", async () => {
    const response = await request(app)
      .post("/api/auth/login")
      .set("X-Forwarded-Proto", "https")
      .send({ email: "maya@ajaia.test", password: DEMO_PASSWORD })
      .expect(200);
    const cookie = response.headers["set-cookie"]?.[0];
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Secure/);
  });

  it("passwords and tokens are stored only as hashes, and never returned", async () => {
    const stored = JSON.stringify([
      (await db.query("SELECT * FROM users")).rows,
      (await db.query("SELECT * FROM sessions")).rows,
    ]);
    expect(stored).not.toContain(DEMO_PASSWORD);
    expect(JSON.stringify((await maya.get("/api/users").expect(200)).body)).not.toMatch(
      /hash|password/,
    );
  });

  it("the answer doesn't reveal whether an email has an account", async () => {
    const attempt = (email: string) =>
      request(app).post("/api/auth/login").send({ email, password: "wrong" }).expect(401);
    const [known, unknown] = [await attempt("maya@ajaia.test"), await attempt("nobody@ajaia.test")];
    expect(unknown.body).toEqual(known.body);
  });

  it("repeated guessing is cut off, without locking out people already signed in", async () => {
    // A separate address, so the other tests in this file keep their own allowance.
    const guess = () =>
      request(app)
        .post("/api/auth/login")
        .set("X-Forwarded-For", "203.0.113.9")
        .send({ email: "maya@ajaia.test", password: "guess" });
    const statuses: number[] = [];
    for (let i = 0; i < 32; i++) statuses.push((await guess()).status);
    expect(statuses.slice(0, 30).every((status) => status === 401)).toBe(true);
    expect(statuses.slice(30)).toEqual([429, 429]);
    await maya.get("/api/auth/me").expect(200);
  });
});

describe("resource exhaustion", () => {
  /** A minimal zip with one compressed entry that claims to unpack to `claimed` bytes. */
  function zipOf(content: Buffer, claimed: number): Buffer {
    const name = Buffer.from("word/document.xml");
    const packed = deflateRawSync(content);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(packed.length, 18);
    local.writeUInt32LE(claimed, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(packed.length, 20);
    central.writeUInt32LE(claimed, 24);
    central.writeUInt16LE(name.length, 28);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(1, 8);
    end.writeUInt16LE(1, 10);
    end.writeUInt32LE(central.length + name.length, 12);
    end.writeUInt32LE(local.length + name.length + packed.length, 16);
    return Buffer.concat([local, name, packed, central, name, end]);
  }

  it.each([
    ["honest", 200 * 1024 * 1024],
    ["lying", 10],
  ])("a zip bomb with an %s size is refused quickly", async (_name, claimed) => {
    const bomb = zipOf(Buffer.alloc(200 * 1024 * 1024), claimed);
    expect(bomb.length).toBeLessThan(2 * 1024 * 1024);
    const started = performance.now();
    await upload(maya, "bomb.docx", bomb).expect(400);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it.each([
    ["quotes", ">".repeat(20_000)],
    ["brackets", "[".repeat(20_000)],
    ["emphasis", "*a_ ".repeat(20_000)],
    ["HTML", "<b>".repeat(20_000)],
  ])("deeply nested %s in Markdown can't hang or crash the server", async (_name, text) => {
    const started = performance.now();
    const { status } = await upload(maya, "nested.md", Buffer.from(text));
    expect([201, 400]).toContain(status);
    expect(performance.now() - started).toBeLessThan(5000);
    await maya.get("/api/health").expect(200);
  });

  it("deeply nested document content is refused", async () => {
    const depth = 20_000;
    const nested = '{"type":"blockquote","content":['.repeat(depth) + "]}".repeat(depth);
    await maya
      .patch(mayaDoc)
      .set("Content-Type", "application/json")
      .send(`{"baseVersion":1,"content":{"type":"doc","content":[${nested}]}}`)
      .expect(400);
  });

  it("oversized requests are refused", async () => {
    await maya
      .post("/api/documents")
      .send({ title: "x".repeat(5 * 1024 * 1024) })
      .expect(413);
    await request(app)
      .post("/api/auth/login")
      .send({ email: "x".repeat(20_000) })
      .expect(413);
  });
});

describe("misconfiguration and information leaks", () => {
  it("pages carry protective headers and don't name the framework", async () => {
    const { headers } = await request(app).get("/").expect(200);
    expect(headers["content-security-policy"]).toContain("script-src 'self'");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'self'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["permissions-policy"]).toContain("camera=()");
    expect(headers["cross-origin-embedder-policy"]).toBe("require-corp");
    expect(headers["strict-transport-security"]).toBeDefined();
    expect(headers["x-powered-by"]).toBeUndefined();
  });

  it("private answers are never cached", async () => {
    const { headers } = await maya.get("/api/documents").expect(200);
    expect(headers["cache-control"]).toBe("no-store");
  });

  it("other sites can't read API responses", async () => {
    const { headers } = await maya
      .get("/api/documents")
      .set("Origin", "https://evil.example")
      .expect(200);
    expect(headers["access-control-allow-origin"]).toBeUndefined();
  });

  it.each([
    "/../package.json",
    "/%2e%2e/%2e%2e/package.json",
    "/assets/..%2f..%2f..%2fpackage.json",
    "/.env",
  ])("files outside the site can't be fetched: %s", async (path) => {
    const { text } = await request(app).get(path);
    expect(text).not.toContain("devDependencies");
    expect(text).not.toContain("DATABASE_URL");
  });

  it("errors explain nothing about the inside of the server", async () => {
    const responses = [
      await maya.post("/api/documents").set("Content-Type", "application/json").send("{broken"),
      await maya.get("/api/nowhere"),
      await upload(maya, "x.docx", Buffer.from("PK\u0003\u0004 broken")),
      await maya.get("/api/documents/%E0%A4%A"),
    ];
    for (const { status, text } of responses) {
      expect(status).toBeGreaterThanOrEqual(400);
      expect(status).toBeLessThan(500);
      expect(text).not.toMatch(/node_modules|\.ts:|\.js:|at .+\(|SELECT/);
    }
  });
});
