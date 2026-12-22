import { basename, extname } from "node:path";
import { generateJSON } from "@tiptap/html/server";
import mammoth from "mammoth";
import { marked } from "marked";
import { documentExtensions } from "../shared/editorSchema.js";
import { MAX_TITLE_LENGTH, type RichTextNode } from "../shared/types.js";
import { emptyContent, parseContent } from "./content.js";
import { badRequest } from "./errors.js";
import { assertUnpacksWithin } from "./zip.js";

const MAX_UNPACKED_BYTES = 30 * 1024 * 1024;
/** Converting blocks the server, so the amount of formatted text is capped. Roughly 300 pages. */
const MAX_HTML_LENGTH = 1_000_000;

export interface ImportedFile {
  title: string;
  content: RichTextNode;
  warnings: string[];
}

function decodeText(data: Buffer): string {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    if (!text.includes("\0")) return text.replace(/\r\n?/g, "\n");
  } catch {
    // Not UTF-8. Reported below, together with binary files that happen to decode.
  }
  throw badRequest("That file isn't readable as text. Save it as UTF-8 and try again.");
}

/** A blank line starts a new paragraph. A single newline becomes a line break. */
function textToContent(text: string): RichTextNode {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((block) => block.replace(/^\n+|\s+$/g, ""))
    .filter(Boolean)
    .map(
      (block): RichTextNode => ({
        type: "paragraph",
        content: block
          .split("\n")
          .flatMap((line, i): RichTextNode[] => [
            ...(i > 0 ? [{ type: "hardBreak" }] : []),
            ...(line ? [{ type: "text", text: line }] : []),
          ]),
      }),
    );
  return paragraphs.length ? { type: "doc", content: paragraphs } : emptyContent();
}

/** The parsers recurse, so text nested thousands of levels deep overflows the stack. */
async function refuseDeepNesting<T>(convert: () => T | Promise<T>): Promise<T> {
  try {
    return await convert();
  } catch (err) {
    if (err instanceof RangeError) throw badRequest("That file is nested too deeply to import.");
    throw err;
  }
}

function htmlToContent(html: string): { content: RichTextNode; warnings: string[] } {
  if (html.length > MAX_HTML_LENGTH) {
    throw badRequest("That file has too much text to import. Split it into smaller files.");
  }
  const warnings: string[] = [];
  if (/<img\b/i.test(html)) warnings.push("Images were left out.");
  if (/<table\b/i.test(html)) warnings.push("Tables were converted to plain paragraphs.");
  // generateJSON keeps only what the editor schema knows, so scripts, styles and
  // event handlers in the source are dropped here rather than filtered by hand.
  const content = generateJSON(html, documentExtensions) as RichTextNode;
  return { content: content.content?.length ? content : emptyContent(), warnings };
}

async function docxToHtml(data: Buffer): Promise<string> {
  try {
    assertUnpacksWithin(data, MAX_UNPACKED_BYTES);
    const { value } = await mammoth.convertToHtml(
      { buffer: data },
      {
        // Mammoth ignores underline and quotes unless told otherwise.
        styleMap: ["u => u", "p[style-name='Quote'] => blockquote > p:fresh"],
        // Keep a marker so the reader is told, without inlining the image data.
        convertImage: mammoth.images.imgElement(async () => ({ src: "" })),
      },
    );
    return value;
  } catch {
    throw badRequest(
      "That .docx file couldn't be read. It may be damaged, password protected or too large.",
    );
  }
}

export async function importFile(filename: string, data: Buffer): Promise<ImportedFile> {
  const extension = extname(filename).toLowerCase();
  const title =
    basename(filename, extname(filename)).trim().slice(0, MAX_TITLE_LENGTH) || "Imported document";

  let result: { content: RichTextNode; warnings: string[] };
  switch (extension) {
    case ".txt":
      result = { content: textToContent(decodeText(data)), warnings: [] };
      break;
    case ".md":
      result = await refuseDeepNesting(async () =>
        // Marked ends every code block with a line break that isn't part of the code.
        htmlToContent(
          (await marked.parse(decodeText(data))).replaceAll("\n</code></pre>", "</code></pre>"),
        ),
      );
      break;
    case ".docx":
      result = await refuseDeepNesting(async () => htmlToContent(await docxToHtml(data)));
      break;
    default:
      throw badRequest("Only .txt, .md and .docx files can be imported.");
  }
  return { title, content: parseContent(result.content), warnings: result.warnings };
}
