import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request, { type Agent } from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, openDb } from "../../server/db";
import { fillMissingPreviews } from "../../server/preview";
import { seed } from "../../server/seed";
import type { DocumentDetail, DocumentListItem, RichTextNode } from "../../shared/types";
import { type App, doc, signIn, startApp } from "../helpers";

let db: Db;
let app: App;
let maya: Agent;
let jonas: Agent;
let sam: Agent;

beforeAll(async () => {
  ({ app, db } = await startApp());
  [maya, jonas, sam] = await Promise.all(["maya", "jonas", "sam"].map((name) => signIn(app, name)));
});

afterAll(() => db.close());

describe("signing in", () => {
  it("rejects a wrong password and requests with no session", async () => {
    await request(app)
      .post("/api/auth/login")
      .send({ email: "maya@ajaia.test", password: "nope" })
      .expect(401);
    await request(app).get("/api/documents").expect(401);
  });

  it("ends the session on sign out", async () => {
    const agent = await signIn(app, "priya");
    await agent.get("/api/auth/me").expect(200);
    await agent.post("/api/auth/logout").expect(204);
    await agent.get("/api/auth/me").expect(401);
  });
});

describe("documents", () => {
  let created: DocumentDetail;
  const url = () => `/api/documents/${created.id}`;

  beforeEach(async () => {
    created = (await maya.post("/api/documents").send({ title: "Plan" }).expect(201)).body;
  });

  it("keeps the title and formatting after reopening", async () => {
    const content: RichTextNode = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Goals" }] },
        ...(doc("Ship it", [{ type: "bold" }, { type: "underline" }]).content ?? []),
      ],
    };
    await maya.patch(url()).send({ content, baseVersion: 1 }).expect(200);
    await maya.patch(url()).send({ title: "  Launch plan " }).expect(200);

    const { body } = await maya.get(url()).expect(200);
    expect(body).toMatchObject({ title: "Launch plan", version: 2, access: "owner", content });
  });

  it("lists documents newest first, with a preview of their opening lines", async () => {
    await maya
      .patch(url())
      .send({ content: doc("Opening line"), baseVersion: 1 })
      .expect(200);
    const { body } = await maya.get("/api/documents").expect(200);
    expect(body[0]).toMatchObject({
      id: created.id,
      preview: [{ kind: "text", text: "Opening line" }],
    });
    expect(body[0]).not.toHaveProperty("content");
  });

  it("rejects empty titles, unknown nodes and unsafe links", async () => {
    await maya.patch(url()).send({ title: "   " }).expect(400);
    await maya
      .patch(url())
      .send({ baseVersion: 1, content: { type: "doc", content: [{ type: "iframe" }] } })
      .expect(400);
    await maya
      .patch(url())
      .send({
        baseVersion: 1,
        content: doc("click", [{ type: "link", attrs: { href: "javascript:alert(1)" } }]),
      })
      .expect(400);
  });

  it("hides documents from people they aren't shared with", async () => {
    await sam.get(url()).expect(404);
    await sam.patch(url()).send({ title: "Mine now" }).expect(404);
    await sam.delete(url()).expect(404);
    await sam.put(`${url()}/shares/sam`).send({ role: "editor" }).expect(404);
    await sam.get("/api/documents/not-a-uuid").expect(404);

    const { body } = await sam.get("/api/documents").expect(200);
    expect((body as DocumentListItem[]).map((d) => d.id)).not.toContain(created.id);
  });

  it("lets a viewer read, an editor write, and only the owner manage", async () => {
    await maya.put(`${url()}/shares/jonas`).send({ role: "viewer" }).expect(200);
    expect((await jonas.get(url()).expect(200)).body.access).toBe("viewer");
    await jonas.patch(url()).send({ title: "Nope" }).expect(403);

    await maya.put(`${url()}/shares/jonas`).send({ role: "editor" }).expect(200);
    await jonas
      .patch(url())
      .send({ content: doc("From Jonas"), baseVersion: 1 })
      .expect(200);
    await jonas.put(`${url()}/shares/sam`).send({ role: "viewer" }).expect(403);
    await jonas.delete(url()).expect(403);

    const listed = (await jonas.get("/api/documents").expect(200)).body as DocumentListItem[];
    expect(listed.find((d) => d.id === created.id)).toMatchObject({
      access: "editor",
      owner: { name: "Maya Chen" },
      updatedBy: "Jonas Weber",
    });
  });

  it("cuts off access as soon as a share is removed", async () => {
    await maya.put(`${url()}/shares/jonas`).send({ role: "editor" }).expect(200);
    await maya.delete(`${url()}/shares/jonas`).expect(200);
    await jonas.get(url()).expect(404);
  });

  it("refuses shares with yourself, strangers and made-up roles", async () => {
    await maya.put(`${url()}/shares/maya`).send({ role: "editor" }).expect(400);
    await maya.put(`${url()}/shares/nobody`).send({ role: "editor" }).expect(404);
    await maya.put(`${url()}/shares/jonas`).send({ role: "owner" }).expect(400);
  });

  it("accepts only one of two saves based on the same version", async () => {
    await maya.put(`${url()}/shares/jonas`).send({ role: "editor" }).expect(200);
    const saves = await Promise.all([
      maya.patch(url()).send({ content: doc("Maya's text"), baseVersion: 1 }),
      jonas.patch(url()).send({ content: doc("Jonas's text"), baseVersion: 1 }),
    ]);
    expect(saves.map((r) => r.status).sort()).toEqual([200, 409]);

    const winner = saves.find((r) => r.status === 200)!.body as DocumentDetail;
    const { body } = await maya.get(url()).expect(200);
    expect(body).toMatchObject({ version: 2, content: winner.content });
  });

  it("deletes a document together with its shares", async () => {
    await maya.put(`${url()}/shares/jonas`).send({ role: "viewer" }).expect(200);
    await maya.delete(url()).expect(204);
    await jonas.get(url()).expect(404);
  });
});

describe("importing through the API", () => {
  it("creates a private document owned by the person who uploaded it", async () => {
    const { body } = await maya
      .post("/api/documents/import")
      .attach("file", Buffer.from("# Réunion\n\nHello"), "Réunion.md")
      .expect(201);
    expect(body.document).toMatchObject({ title: "Réunion", access: "owner", sharedWith: 0 });
    await maya.get(`/api/documents/${body.document.id}`).expect(200);
    await jonas.get(`/api/documents/${body.document.id}`).expect(404);
  });

  it("refuses files over the size limit, and requests with no file", async () => {
    await maya
      .post("/api/documents/import")
      .attach("file", Buffer.alloc(2 * 1024 * 1024 + 1, "a"), "big.txt")
      .expect(413);
    await maya.post("/api/documents/import").expect(400);
  });
});

describe("saved data", () => {
  it("gets previews when it was saved before they existed", async () => {
    await db.query("UPDATE documents SET preview = NULL WHERE owner_id = 'jonas'");
    await fillMissingPreviews(db);
    const listed = (await jonas.get("/api/documents").expect(200)).body as DocumentListItem[];
    const rota = listed.find((d) => d.title === "Support rota, January");
    expect(rota?.preview[0]).toEqual({ kind: "heading", text: "Support rota, January" });
  });

  it("is still there after the server restarts", async () => {
    const folder = await mkdtemp(join(tmpdir(), "ajaia-"));
    try {
      const first = await openDb({ dataDir: join(folder, "db") });
      await seed(first);
      await first.query("UPDATE documents SET title = 'Edited' WHERE owner_id = 'maya'");
      await first.close();

      const second = await openDb({ dataDir: join(folder, "db") });
      await seed(second);
      const { rows } = await second.query("SELECT title FROM documents WHERE owner_id = 'maya'");
      await second.close();
      expect(rows).toEqual([{ title: "Edited" }]);
    } finally {
      await rm(folder, { recursive: true });
    }
  });
});
