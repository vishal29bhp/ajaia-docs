import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import request, { type Agent } from "supertest";
import { createApp } from "../server/app";
import { type Db, openDb } from "../server/db";
import { seed } from "../server/seed";
import { DEMO_PASSWORD } from "../shared/demo";
import type { DocumentDetail, DocumentSummary, RichTextNode } from "../shared/types";

let db: Db;
let app: ReturnType<typeof createApp>;
let maya: Agent;
let jonas: Agent;
let sam: Agent;

const doc = (value: string, marks?: RichTextNode["marks"]): RichTextNode => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: value, ...(marks && { marks }) }] }],
});

async function signIn(name: string): Promise<Agent> {
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ email: `${name}@ajaia.test`, password: DEMO_PASSWORD })
    .expect(200);
  return agent;
}

beforeAll(async () => {
  // In-memory PGlite by default. CI also runs this file against a real Postgres server.
  db = await openDb({ databaseUrl: process.env.TEST_DATABASE_URL });
  await seed(db);
  app = createApp(db);
  [maya, jonas, sam] = await Promise.all(["maya", "jonas", "sam"].map(signIn));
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
    const agent = await signIn("priya");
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
    expect((body as DocumentSummary[]).map((d) => d.id)).not.toContain(created.id);
  });

  it("lets a viewer read, an editor write, and only the owner manage", async () => {
    await maya.put(`${url()}/shares/jonas`).send({ role: "viewer" }).expect(200);
    expect((await jonas.get(url()).expect(200)).body.access).toBe("viewer");
    await jonas.patch(url()).send({ title: "Nope" }).expect(403);

    await maya.put(`${url()}/shares/jonas`).send({ role: "editor" }).expect(200);
    await jonas.patch(url()).send({ content: doc("From Jonas"), baseVersion: 1 }).expect(200);
    await jonas.put(`${url()}/shares/sam`).send({ role: "viewer" }).expect(403);
    await jonas.delete(url()).expect(403);

    const listed = (await jonas.get("/api/documents").expect(200)).body as DocumentSummary[];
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
