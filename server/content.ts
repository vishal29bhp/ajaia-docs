import { getSchema } from "@tiptap/core";
import { documentExtensions, SAFE_LINK } from "../shared/editorSchema.js";
import type { RichTextNode } from "../shared/types.js";
import { ApiError, badRequest } from "./errors.js";

const MAX_CONTENT_BYTES = 3 * 1024 * 1024;

export const schema = getSchema(documentExtensions);

export const emptyContent = (): RichTextNode => ({ type: "doc", content: [{ type: "paragraph" }] });

/**
 * Checks untrusted content against the editor's schema and returns a normalized copy.
 * Unknown nodes, marks and attributes never reach the database.
 */
export function parseContent(input: unknown): RichTextNode {
  let normalized: RichTextNode;
  try {
    const node = schema.nodeFromJSON(input);
    node.check();
    if (node.type !== schema.topNodeType) throw new Error("not a document");
    node.descendants((child) => {
      for (const mark of child.marks) {
        if (mark.type.name === "link" && !SAFE_LINK.test(String(mark.attrs.href))) {
          throw new Error("unsafe link");
        }
      }
    });
    normalized = node.toJSON() as RichTextNode;
  } catch {
    throw badRequest("The document content is not in a format this editor supports.");
  }
  if (Buffer.byteLength(JSON.stringify(normalized)) > MAX_CONTENT_BYTES) {
    throw new ApiError(413, "too_large", "This document is too large to save.");
  }
  return normalized;
}
