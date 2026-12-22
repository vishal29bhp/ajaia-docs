import { z } from "zod";
import type { DocumentVersion, RichTextNode, VersionSummary } from "../shared/types.js";
import { emptyContent } from "./content.js";
import type { Db } from "./db.js";
import { notFound } from "./errors.js";
import { buildPreview } from "./preview.js";

/** Autosaves by one person within this time count as one version, not dozens. */
const SESSION = "5 minutes";
/** The oldest versions beyond this many are dropped, which bounds what a document can store. */
export const MAX_VERSIONS = 50;

interface VersionRow {
  version: number;
  saved_at: Date;
  saved_by_name: string;
}

/** The current content and every earlier one that was kept, for the document in $1. */
const versionsOfDocument = `
  FROM (
    SELECT version, content, saved_by, saved_at FROM document_versions WHERE document_id = $1
    UNION ALL
    SELECT version, content, COALESCE(content_by, updated_by), COALESCE(content_at, updated_at)
      FROM documents WHERE id = $1
  ) v JOIN users u ON u.id = v.saved_by`;

const toSummary = (row: VersionRow): VersionSummary => ({
  version: row.version,
  savedAt: row.saved_at.toISOString(),
  savedBy: row.saved_by_name,
});

/** Newest first. The first entry is the current content. */
export async function listVersions(db: Db, documentId: string): Promise<VersionSummary[]> {
  const { rows } = await db.query<VersionRow>(
    `SELECT v.version, v.saved_at, u.name AS saved_by_name ${versionsOfDocument}
      ORDER BY v.version DESC`,
    [documentId],
  );
  return rows.map(toSummary);
}

export async function loadVersion(
  db: Db,
  documentId: string,
  version: string,
): Promise<DocumentVersion> {
  const number = z.coerce
    .number()
    .int()
    .positive()
    .max(2 ** 31 - 1)
    .safeParse(version);
  const { rows } = number.success
    ? await db.query<VersionRow & { content: RichTextNode }>(
        `SELECT v.version, v.content, v.saved_at, u.name AS saved_by_name ${versionsOfDocument}
          WHERE v.version = $2`,
        [documentId, number.data],
      )
    : { rows: [] };
  if (!rows[0]) throw notFound("That version is no longer available.");
  return { ...toSummary(rows[0]), content: rows[0].content };
}

/**
 * Replaces a document's content. Resolves to false, changing nothing, when `baseVersion` is
 * given and is no longer the current version.
 *
 * What is replaced goes into the history if someone else wrote it, if this spell of editing
 * has lasted longer than SESSION, if it is what the document started with, or if
 * `keepPrevious` asks for it. Checking, keeping and replacing are one statement, so two
 * saves at the same moment can't both succeed or lose a version between them.
 */
export async function saveContent(
  db: Db,
  documentId: string,
  userId: string,
  content: RichTextNode,
  options: { baseVersion?: number; keepPrevious?: boolean },
): Promise<boolean> {
  const { rows } = await db.query<{ kept: number }>(
    `WITH old AS (
       SELECT id, version, content,
              COALESCE(content_by, updated_by) AS saved_by,
              COALESCE(content_at, updated_at) AS saved_at,
              $6::boolean
                OR version = 1
                OR COALESCE(content_by, updated_by) <> $2
                OR COALESCE(content_started_at, updated_at) < now() - interval '${SESSION}'
                AS new_session
         FROM documents
        WHERE id = $1 AND ($5::int IS NULL OR version = $5)
          FOR UPDATE
     ), kept AS (
       INSERT INTO document_versions (document_id, version, content, saved_by, saved_at)
       SELECT id, version, content, saved_by, saved_at FROM old
        WHERE new_session AND content <> $7::jsonb
       RETURNING version
     )
     UPDATE documents d
        SET content            = $3,
            preview            = $4,
            version            = old.version + 1,
            content_by         = $2,
            content_at         = now(),
            content_started_at = CASE WHEN old.new_session THEN now()
                                      ELSE COALESCE(d.content_started_at, now()) END,
            updated_by         = $2,
            updated_at         = now()
       FROM old
      WHERE d.id = old.id
      RETURNING (SELECT count(*)::int FROM kept) AS kept`,
    [
      documentId,
      userId,
      JSON.stringify(content),
      JSON.stringify(buildPreview(content)),
      options.baseVersion ?? null,
      options.keepPrevious ?? false,
      JSON.stringify(emptyContent()),
    ],
  );
  if (rows[0]?.kept) {
    await db.query(
      `DELETE FROM document_versions
        WHERE document_id = $1 AND version <= (
          SELECT version FROM document_versions WHERE document_id = $1
           ORDER BY version DESC OFFSET $2 LIMIT 1)`,
      [documentId, MAX_VERSIONS],
    );
  }
  return rows.length > 0;
}
