import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

/** The small part of a Postgres client the app uses. */
export interface Db {
  query<Row>(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>;
  close(): Promise<void>;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id            text PRIMARY KEY,
    name          text NOT NULL,
    email         text NOT NULL UNIQUE,
    password_hash text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    user_id    text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS documents (
    id         uuid PRIMARY KEY,
    owner_id   text NOT NULL REFERENCES users(id),
    title      text NOT NULL,
    content    jsonb NOT NULL,
    version    integer NOT NULL DEFAULT 1,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    updated_by text NOT NULL REFERENCES users(id)
  )`,
  `CREATE INDEX IF NOT EXISTS documents_owner ON documents(owner_id)`,
  `CREATE TABLE IF NOT EXISTS shares (
    document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role        text NOT NULL CHECK (role IN ('viewer', 'editor')),
    PRIMARY KEY (document_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS shares_user ON shares(user_id)`,
  // Added after the first release. Null until fillMissingPreviews has run.
  `ALTER TABLE documents ADD COLUMN IF NOT EXISTS preview jsonb`,
  // Who wrote the current content, and when that spell of editing began. Null on documents
  // saved before version history existed, where updated_by and updated_at stand in for them.
  `ALTER TABLE documents
     ADD COLUMN IF NOT EXISTS content_by text REFERENCES users(id),
     ADD COLUMN IF NOT EXISTS content_at timestamptz,
     ADD COLUMN IF NOT EXISTS content_started_at timestamptz`,
  // Earlier contents only. The current one stays in documents.
  `CREATE TABLE IF NOT EXISTS document_versions (
    document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version     integer NOT NULL,
    content     jsonb NOT NULL,
    saved_by    text NOT NULL REFERENCES users(id),
    saved_at    timestamptz NOT NULL,
    PRIMARY KEY (document_id, version)
  )`,
];

/**
 * Uses the Postgres server at `databaseUrl` when there is one. Otherwise runs PGlite,
 * which is Postgres itself compiled to WebAssembly, so local development and tests need
 * no database install and still run exactly the SQL that production runs.
 *
 * `dataDir` is where PGlite keeps its files. Leave it out for an in-memory database.
 */
export async function openDb(
  options: { databaseUrl?: string; dataDir?: string } = {},
): Promise<Db> {
  let db: Db;
  if (options.databaseUrl) {
    const pool = new pg.Pool({ connectionString: options.databaseUrl, max: 5 });
    // An idle connection dropping must not take the process down. The pool replaces it.
    pool.on("error", (err) => console.error("Idle database connection failed:", err.message));
    db = {
      query: async <Row>(sql: string, params?: unknown[]) => {
        const { rows } = await pool.query(sql, params);
        return { rows: rows as Row[] };
      },
      close: () => pool.end(),
    };
  } else {
    if (options.dataDir) mkdirSync(dirname(options.dataDir), { recursive: true });
    const lite = await PGlite.create(options.dataDir);
    db = {
      query: async <Row>(sql: string, params?: unknown[]) => lite.query<Row>(sql, params),
      close: () => lite.close(),
    };
  }
  for (const statement of SCHEMA) await db.query(statement);
  return db;
}
