import type { ExportFormat, RichTextNode } from "../shared/types.js";
import { badRequest } from "./errors.js";
import { toDocx } from "./exportDocx.js";
import { toMarkdown } from "./exportMarkdown.js";

/** Turns a title into a name every operating system accepts. */
export function exportFilename(title: string, format: ExportFormat): string {
  const name = title
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/^[. ]+|[. ]+$/g, "")
    .slice(0, 120);
  return `${name || "Document"}.${format}`;
}

export async function exportFile(
  title: string,
  content: RichTextNode,
  format: ExportFormat,
): Promise<{ filename: string; data: Buffer }> {
  try {
    const data = format === "md" ? Buffer.from(toMarkdown(content)) : await toDocx(title, content);
    return { filename: exportFilename(title, format), data };
  } catch (err) {
    // Both writers recurse, so content nested thousands of levels deep overflows the stack.
    if (err instanceof RangeError)
      throw badRequest("This document is nested too deeply to export.");
    throw err;
  }
}
