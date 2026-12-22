/** Types that cross the API boundary. Imported by both the server and the client. */

/** What the signed-in user may do with a document. */
export type Access = "owner" | "editor" | "viewer";

/** What an owner can grant. Ownership itself is never granted. */
export type ShareRole = Exclude<Access, "owner">;

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface RichTextMark {
  type: string;
  attrs?: Record<string, unknown>;
}

/** A TipTap/ProseMirror JSON node. */
export interface RichTextNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichTextNode[];
  marks?: RichTextMark[];
  text?: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  access: Access;
  owner: User;
  /** How many people the document is shared with, not counting the owner. */
  sharedWith: number;
  updatedAt: string;
  updatedBy: string;
}

export interface PreviewLine {
  kind: "heading" | "text" | "item";
  text: string;
}

/** A document as shown in the library. */
export interface DocumentListItem extends DocumentSummary {
  preview: PreviewLine[];
}

export interface DocumentDetail extends DocumentSummary {
  content: RichTextNode;
  /** Increases with every content save. Sent back on save to detect conflicts. */
  version: number;
}

/** One entry in a document's history. */
export interface VersionSummary {
  version: number;
  savedAt: string;
  savedBy: string;
}

export interface DocumentVersion extends VersionSummary {
  content: RichTextNode;
}

export type ExportFormat = "md" | "docx";

export interface Share {
  user: User;
  role: ShareRole;
}

export interface ImportResult {
  document: DocumentDetail;
  /** Plain-language notes about anything the import could not keep. */
  warnings: string[];
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}

export const MAX_TITLE_LENGTH = 200;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const IMPORT_EXTENSIONS = [".txt", ".md", ".docx"] as const;
