import type { Agent } from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../../server/db";
import { MAX_VERSIONS } from "../../server/versions";
import type { DocumentDetail, DocumentVersion, VersionSummary } from "../../shared/types";
import { doc, signIn, startApp } from "../helpers";

let db: Db;
let maya: Agent;
let jonas: Agent;
let current: DocumentDetail;
const url = () => `/api/documents/${current.id}`;

beforeAll(async () => {
  const started = await startApp();
  db = started.db;
  [maya, jonas] = await Promise.all([signIn(started.app, "maya"), signIn(started.app, "jonas")]);
});

afterAll(() => db.close());

beforeEach(async () => {
  current = (await maya.post("/api/documents").send({ title: "Plan" }).expect(201)).body;
  await maya.put(`${url()}/shares/jonas`).send({ role: "editor" }).expect(200);
});

async function save(who: Agent, text: string) {
  const change = { content: doc(text), baseVersion: current.version };
  current = (await who.patch(url()).send(change).expect(200)).body;
}

/** Makes the present spell of editing look as if it began `minutes` ago. */
const letTimePass = (minutes: number) =>
  db.query(
    `UPDATE documents SET content_started_at = content_started_at - make_interval(mins => $2)
      WHERE id = $1`,
    [current.id, minutes],
  );

/** The text of every version, newest first. */
async function history(): Promise<string[]> {
  const list = (await maya.get(`${url()}/versions`).expect(200)).body as VersionSummary[];
  const versions = await Promise.all(
    list.map(async ({ version }) => (await maya.get(`${url()}/versions/${version}`)).body),
  );
  return (versions as DocumentVersion[]).map(
    ({ content }) => content.content?.[0]?.content?.[0]?.text ?? "",
  );
}

describe("version history", () => {
  it("groups one person's quick saves, and starts a new version after a while", async () => {
    await save(maya, "a");
    await save(maya, "ab");
    await save(maya, "abc");
    expect(await history()).toEqual(["abc"]);

    await letTimePass(6);
    await save(maya, "abc later");
    await save(maya, "abc later still");
    expect(await history()).toEqual(["abc later still", "abc"]);
  });

  it("keeps what one person wrote when another changes it, with the right names", async () => {
    await save(maya, "Maya's text");
    await save(jonas, "Jonas's text");
    await save(maya, "Maya again");
    expect(await history()).toEqual(["Maya again", "Jonas's text", "Maya's text"]);

    const { body } = await jonas.get(`${url()}/versions`).expect(200);
    expect((body as VersionSummary[]).map((v) => v.savedBy)).toEqual([
      "Maya Chen",
      "Jonas Weber",
      "Maya Chen",
    ]);
  });

  it("always keeps what an imported document started with", async () => {
    current = (
      await maya
        .post("/api/documents/import")
        .attach("file", Buffer.from("Original"), "notes.txt")
        .expect(201)
    ).body.document;
    await save(maya, "Replaced");
    expect(await history()).toEqual(["Replaced", "Original"]);
  });

  it("restores a version as a new one, so the restore can be undone", async () => {
    await save(maya, "First");
    const first = current.version;
    await save(jonas, "Second");

    const restored = (await jonas.post(`${url()}/versions/${first}/restore`).expect(200))
      .body as DocumentDetail;
    expect(restored).toMatchObject({
      content: doc("First"),
      version: current.version + 1,
      updatedBy: "Jonas Weber",
    });
    expect(await history()).toEqual(["First", "Second", "First"]);
  });

  it("makes an open editor notice a restore instead of overwriting it", async () => {
    await save(maya, "First");
    const first = current.version;
    await save(jonas, "Second");
    await maya.post(`${url()}/versions/${first}/restore`).expect(200);
    await jonas
      .patch(url())
      .send({ content: doc("Stale"), baseVersion: current.version })
      .expect(409);
  });

  it("loses nothing when a save and a restore happen at once", async () => {
    await save(maya, "First");
    const first = current.version;
    await save(jonas, "Second");
    const base = current.version;
    await letTimePass(6);

    const [saved, restored] = await Promise.all([
      jonas.patch(url()).send({ content: doc("Third"), baseVersion: base }),
      maya.post(`${url()}/versions/${first}/restore`),
    ]);
    expect(restored.status).toBe(200);
    // Either the save came first and is in the history, or it was refused and Jonas is told.
    expect([200, 409]).toContain(saved.status);
    const texts = await history();
    expect(texts[0]).toBe("First");
    expect(texts).toContain("Second");
    expect(texts.includes("Third")).toBe(saved.status === 200);
  });

  it("renaming doesn't add a version or change who wrote the text", async () => {
    await save(maya, "Maya's text");
    await jonas.patch(url()).send({ title: "New name" }).expect(200);
    const { body } = await maya.get(`${url()}/versions`).expect(200);
    expect(body).toMatchObject([{ savedBy: "Maya Chen" }]);
  });

  it(`keeps the newest ${MAX_VERSIONS} earlier versions`, async () => {
    for (let i = 0; i < MAX_VERSIONS + 3; i++) await save(i % 2 ? maya : jonas, `Edit ${i}`);
    const texts = await history();
    expect(texts).toHaveLength(MAX_VERSIONS + 1);
    expect(texts[0]).toBe(`Edit ${MAX_VERSIONS + 2}`);
    expect(texts.at(-1)).toBe("Edit 2");
  });

  it("works for documents saved before history existed", async () => {
    await save(maya, "Old text");
    await db.query(
      `UPDATE documents SET content_by = NULL, content_at = NULL, content_started_at = NULL,
              updated_at = now() - interval '1 day' WHERE id = $1`,
      [current.id],
    );
    expect(await history()).toEqual(["Old text"]);
    await save(maya, "New text");
    expect(await history()).toEqual(["New text", "Old text"]);
  });

  it("answers 404 for versions that don't exist", async () => {
    for (const version of ["99", "0", "-1", "abc", "99999999999"]) {
      await maya.get(`${url()}/versions/${version}`).expect(404);
      await maya.post(`${url()}/versions/${version}/restore`).expect(404);
    }
  });

  it("is deleted together with the document", async () => {
    await save(maya, "One");
    await save(jonas, "Two");
    await maya.delete(url()).expect(204);
    const { rows } = await db.query("SELECT 1 FROM document_versions WHERE document_id = $1", [
      current.id,
    ]);
    expect(rows).toEqual([]);
  });
});
