import { randomUUID } from "node:crypto";
import express, { Router } from "express";
import multer from "multer";
import { z } from "zod";
import {
  type Access,
  type DocumentDetail,
  type DocumentListItem,
  type DocumentSummary,
  type ImportResult,
  MAX_IMPORT_BYTES,
  MAX_TITLE_LENGTH,
  type PreviewLine,
  type RichTextNode,
  type Share,
  type User,
} from "../shared/types.js";
import { currentUser, requireUser } from "./auth.js";
import { emptyContent, parseContent } from "./content.js";
import type { Db } from "./db.js";
import { ApiError, badRequest, forbidden, notFound } from "./errors.js";
import { exportFile } from "./exportFile.js";
import { importFile } from "./importFile.js";
import { buildPreview } from "./preview.js";
import { listVersions, loadVersion, saveContent } from "./versions.js";

interface SummaryRow {
  id: string;
  title: string;
  access: Access;
  updated_at: Date;
  updated_by_name: string;
  owner_id: string;
  owner_name: string;
  owner_email: string;
  shared_with: number;
}

interface DetailRow extends SummaryRow {
  content: RichTextNode;
  version: number;
}

/**
 * Every read goes through this join, so a document the user ($1) neither owns nor was
 * given can't be returned by accident: there is no row for it.
 */
const summaryColumns = `
  d.id, d.title, d.updated_at,
  CASE WHEN d.owner_id = $1 THEN 'owner' ELSE s.role END AS access,
  o.id AS owner_id, o.name AS owner_name, o.email AS owner_email,
  e.name AS updated_by_name,
  (SELECT count(*)::int FROM shares x WHERE x.document_id = d.id) AS shared_with`;

const accessibleDocuments = `
  FROM documents d
  JOIN users o ON o.id = d.owner_id
  JOIN users e ON e.id = d.updated_by
  LEFT JOIN shares s ON s.document_id = d.id AND s.user_id = $1
  WHERE (d.owner_id = $1 OR s.user_id IS NOT NULL)`;

const toSummary = (row: SummaryRow): DocumentSummary => ({
  id: row.id,
  title: row.title,
  access: row.access,
  owner: { id: row.owner_id, name: row.owner_name, email: row.owner_email },
  sharedWith: row.shared_with,
  updatedAt: row.updated_at.toISOString(),
  updatedBy: row.updated_by_name,
});

const toDetail = (row: DetailRow): DocumentDetail => ({
  ...toSummary(row),
  content: row.content,
  version: row.version,
});

const titleSchema = z
  .string("Enter a title.")
  .trim()
  .min(1, "A document needs a title.")
  .max(MAX_TITLE_LENGTH, `Keep the title under ${MAX_TITLE_LENGTH} characters.`);

const createSchema = z.object({
  title: titleSchema.default("Untitled document"),
  content: z.unknown().optional(),
});

const updateSchema = z
  .object({
    title: titleSchema.optional(),
    content: z.unknown().optional(),
    baseVersion: z.number().int().positive().optional(),
  })
  .refine((body) => body.title !== undefined || body.content !== undefined, "Nothing to update.")
  .refine(
    (body) => body.content === undefined || body.baseVersion !== undefined,
    "Saving content needs the version it was based on.",
  );

const shareSchema = z.object({
  role: z.enum(["viewer", "editor"], "Choose viewer or editor."),
});

const exportSchema = z.object({
  format: z.enum(["md", "docx"], "Choose Markdown (md) or Word (docx)."),
});

export function documentsRouter(db: Db): Router {
  const router = Router();
  router.use(requireUser(db));
  router.use(express.json({ limit: "4mb" }));

  /** Loads a document the user may see. Everyone else gets the same 404 as for a bad id. */
  async function load(id: string, user: User): Promise<DocumentDetail> {
    if (!z.uuid().safeParse(id).success) throw notFound("Document not found.");
    const { rows } = await db.query<DetailRow>(
      `SELECT ${summaryColumns}, d.content, d.version ${accessibleDocuments} AND d.id = $2`,
      [user.id, id],
    );
    if (!rows[0]) throw notFound("This document doesn't exist, or it hasn't been shared with you.");
    return toDetail(rows[0]);
  }

  async function loadOwned(id: string, user: User): Promise<DocumentDetail> {
    const document = await load(id, user);
    if (document.access !== "owner") throw forbidden("Only the owner can do that.");
    return document;
  }

  async function loadEditable(id: string, user: User): Promise<DocumentDetail> {
    const document = await load(id, user);
    if (document.access === "viewer") {
      throw forbidden("You have view-only access to this document.");
    }
    return document;
  }

  async function create(user: User, title: string, content: RichTextNode): Promise<DocumentDetail> {
    const id = randomUUID();
    await db.query(
      `INSERT INTO documents (id, owner_id, title, content, preview, updated_by)
       VALUES ($1, $2, $3, $4, $5, $2)`,
      [id, user.id, title, JSON.stringify(content), JSON.stringify(buildPreview(content))],
    );
    return load(id, user);
  }

  async function listShares(documentId: string): Promise<Share[]> {
    const { rows } = await db.query<User & { role: Share["role"] }>(
      `SELECT u.id, u.name, u.email, s.role
         FROM shares s JOIN users u ON u.id = s.user_id
        WHERE s.document_id = $1 ORDER BY u.name`,
      [documentId],
    );
    return rows.map(({ role, ...user }) => ({ user, role }));
  }

  router.get("/", async (_req, res) => {
    const { rows } = await db.query<SummaryRow & { preview: PreviewLine[] | null }>(
      `SELECT ${summaryColumns}, d.preview ${accessibleDocuments} ORDER BY d.updated_at DESC`,
      [currentUser(res).id],
    );
    const body: DocumentListItem[] = rows.map((row) => ({
      ...toSummary(row),
      preview: row.preview ?? [],
    }));
    res.json(body);
  });

  router.post("/", async (req, res) => {
    const { title, content } = createSchema.parse(req.body ?? {});
    const parsed = content === undefined ? emptyContent() : parseContent(content);
    res.status(201).json(await create(currentUser(res), title, parsed));
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMPORT_BYTES, files: 1 },
    // Browsers send file names as UTF-8, which multer would otherwise read as latin1.
    defParamCharset: "utf8",
  });

  router.post("/import", upload.single("file"), async (req, res) => {
    if (!req.file) throw badRequest("Choose a file to import.");
    const imported = await importFile(req.file.originalname, req.file.buffer);
    const body: ImportResult = {
      document: await create(currentUser(res), imported.title, imported.content),
      warnings: imported.warnings,
    };
    res.status(201).json(body);
  });

  router.get("/:id", async (req, res) => {
    res.json(await load(req.params.id, currentUser(res)));
  });

  router.patch("/:id", async (req, res) => {
    const user = currentUser(res);
    const document = await loadEditable(req.params.id, user);
    const body = updateSchema.parse(req.body);

    if (body.content !== undefined) {
      const saved = await saveContent(db, document.id, user.id, parseContent(body.content), {
        baseVersion: body.baseVersion,
      });
      if (!saved) {
        const latest = await load(document.id, user);
        throw new ApiError(
          409,
          "conflict",
          `${latest.updatedBy} saved a newer version of this document.`,
        );
      }
    }
    if (body.title !== undefined) {
      await db.query(
        "UPDATE documents SET title = $2, updated_at = now(), updated_by = $3 WHERE id = $1",
        [document.id, body.title, user.id],
      );
    }
    res.json(await load(document.id, user));
  });

  // Earlier versions can hold text that was removed on purpose, so viewers don't see them.
  router.get("/:id/versions", async (req, res) => {
    const document = await loadEditable(req.params.id, currentUser(res));
    res.json(await listVersions(db, document.id));
  });

  router.get("/:id/versions/:version", async (req, res) => {
    const document = await loadEditable(req.params.id, currentUser(res));
    res.json(await loadVersion(db, document.id, req.params.version));
  });

  router.post("/:id/versions/:version/restore", async (req, res) => {
    const user = currentUser(res);
    const document = await loadEditable(req.params.id, user);
    const { content } = await loadVersion(db, document.id, req.params.version);
    await saveContent(db, document.id, user.id, content, { keepPrevious: true });
    res.json(await load(document.id, user));
  });

  router.get("/:id/export", async (req, res) => {
    const document = await load(req.params.id, currentUser(res));
    const { format } = exportSchema.parse(req.query);
    const { filename, data } = await exportFile(document.title, document.content, format);
    res.attachment(filename).send(data);
  });

  router.delete("/:id", async (req, res) => {
    const document = await loadOwned(req.params.id, currentUser(res));
    await db.query("DELETE FROM documents WHERE id = $1", [document.id]);
    res.status(204).end();
  });

  router.get("/:id/shares", async (req, res) => {
    const document = await loadOwned(req.params.id, currentUser(res));
    res.json(await listShares(document.id));
  });

  router.put("/:id/shares/:userId", async (req, res) => {
    const user = currentUser(res);
    const document = await loadOwned(req.params.id, user);
    const { role } = shareSchema.parse(req.body);
    if (req.params.userId === user.id) throw badRequest("You already own this document.");

    const { rows } = await db.query(
      `INSERT INTO shares (document_id, user_id, role)
       SELECT $1::uuid, id, $3 FROM users WHERE id = $2
       ON CONFLICT (document_id, user_id) DO UPDATE SET role = excluded.role
       RETURNING user_id`,
      [document.id, req.params.userId, role],
    );
    if (!rows[0]) throw notFound("That person doesn't have an account.");
    res.json(await listShares(document.id));
  });

  router.delete("/:id/shares/:userId", async (req, res) => {
    const document = await loadOwned(req.params.id, currentUser(res));
    await db.query("DELETE FROM shares WHERE document_id = $1 AND user_id = $2", [
      document.id,
      req.params.userId,
    ]);
    res.json(await listShares(document.id));
  });

  return router;
}
