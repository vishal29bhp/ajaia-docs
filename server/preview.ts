import type { PreviewLine, RichTextNode } from "../shared/types.js";
import type { Db } from "./db.js";

const MAX_LINES = 8;
const MAX_LINE_LENGTH = 90;

function textOf(node: RichTextNode): string {
  if (node.type === "hardBreak") return " ";
  return node.text ?? (node.content ?? []).map(textOf).join("");
}

/**
 * The first few lines of a document, for the thumbnail in the library. Stored next to the
 * content on every save, so listing documents never has to read their full content.
 */
export function buildPreview(content: RichTextNode): PreviewLine[] {
  const lines: PreviewLine[] = [];

  const visit = (node: RichTextNode, inList: boolean) => {
    if (lines.length >= MAX_LINES) return;
    if (node.type === "paragraph" || node.type === "heading" || node.type === "codeBlock") {
      const text = textOf(node).trim().slice(0, MAX_LINE_LENGTH);
      if (text)
        lines.push({ kind: node.type === "heading" ? "heading" : inList ? "item" : "text", text });
      return;
    }
    for (const child of node.content ?? []) visit(child, inList || node.type === "listItem");
  };

  visit(content, false);
  return lines;
}

/** Gives documents saved before previews existed theirs. Does nothing once all have one. */
export async function fillMissingPreviews(db: Db): Promise<void> {
  const { rows } = await db.query<{ id: string; content: RichTextNode }>(
    "SELECT id, content FROM documents WHERE preview IS NULL",
  );
  for (const { id, content } of rows) {
    await db.query("UPDATE documents SET preview = $2 WHERE id = $1 AND preview IS NULL", [
      id,
      JSON.stringify(buildPreview(content)),
    ]);
  }
}
