import request, { type Agent } from "supertest";
import { createApp } from "../server/app";
import { type Db, openDb } from "../server/db";
import { seed } from "../server/seed";
import { DEMO_PASSWORD } from "../shared/demo";
import type { RichTextNode } from "../shared/types";

export type App = ReturnType<typeof createApp>;

/** The real app with seeded accounts, on in-memory PGlite or the server in TEST_DATABASE_URL. */
export async function startApp(clientDir?: string): Promise<{ app: App; db: Db }> {
  const db = await openDb({ databaseUrl: process.env.TEST_DATABASE_URL });
  await seed(db);
  return { app: createApp(db, clientDir), db };
}

/** An HTTP client that stays signed in as one of the demo accounts. */
export async function signIn(app: App, name: string): Promise<Agent> {
  const agent = request.agent(app);
  await agent
    .post("/api/auth/login")
    .send({ email: `${name}@ajaia.test`, password: DEMO_PASSWORD })
    .expect(200);
  return agent;
}

/** A one-paragraph document. */
export const doc = (value: string, marks?: RichTextNode["marks"]): RichTextNode => ({
  type: "doc",
  content: [
    { type: "paragraph", content: [{ type: "text", text: value, ...(marks && { marks }) }] },
  ],
});
