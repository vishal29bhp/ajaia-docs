import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  HeadingLevel,
  type ILevelsOptions,
  type IParagraphOptions,
  LevelFormat,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import type { RichTextNode } from "../shared/types.js";

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];
const MONOSPACE = "Courier New";
const INDENT = 720; // Half an inch, in Word's unit of a twentieth of a point.
const MAX_LIST_LEVEL = 8; // Word has nine.

/** Characters XML can't hold. One of them would make Word refuse the whole file. */
const plain = (text = "") =>
  text.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "");

function inline(nodes: RichTextNode[] = []): (TextRun | ExternalHyperlink)[] {
  return nodes.map((node) => {
    if (node.type === "hardBreak") return new TextRun({ break: 1 });
    const mark = (type: string) => node.marks?.find((m) => m.type === type);
    const link = mark("link");
    // `false` would be written out, and would turn off a heading's own bold.
    const on = (type: string) => (mark(type) ? true : undefined);
    const run = new TextRun({
      text: plain(node.text),
      bold: on("bold"),
      italics: on("italic"),
      strike: on("strike"),
      underline: mark("underline") ? {} : undefined,
      font: mark("code") ? MONOSPACE : undefined,
      style: link ? "Hyperlink" : undefined,
    });
    return link ? new ExternalHyperlink({ link: String(link.attrs?.href), children: [run] }) : run;
  });
}

const levels = (format: "bullet" | "decimal", start = 1): ILevelsOptions[] =>
  Array.from({ length: MAX_LIST_LEVEL + 1 }, (_, level) => ({
    level,
    start,
    format: format === "bullet" ? LevelFormat.BULLET : LevelFormat.DECIMAL,
    text: format === "bullet" ? "•" : `%${level + 1}.`,
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: INDENT * (level + 1), hanging: 360 } } },
  }));

export async function toDocx(title: string, content: RichTextNode): Promise<Buffer> {
  const paragraphs: Paragraph[] = [];
  // Every numbered list gets a definition of its own, or Word would keep counting across them.
  const numbering = [{ reference: "bullets", levels: levels("bullet") }];

  /** `base` is what the blocks around this one add to its paragraphs, such as a list marker. */
  function visit(node: RichTextNode, base: IParagraphOptions, depth: number): void {
    const add = (options: IParagraphOptions) =>
      paragraphs.push(new Paragraph({ ...base, ...options }));
    switch (node.type) {
      case "paragraph":
        add({ children: inline(node.content) });
        break;
      case "heading":
        add({ heading: HEADINGS[Number(node.attrs?.level) - 1], children: inline(node.content) });
        break;
      case "codeBlock": {
        const lines = plain(node.content?.[0]?.text).split("\n");
        add({
          children: lines.map((text, i) => new TextRun({ text, font: MONOSPACE, break: i && 1 })),
        });
        break;
      }
      case "horizontalRule":
        add({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "BBBBBB" } } });
        break;
      case "blockquote":
        for (const child of node.content ?? []) visit(child, { ...base, style: "Quote" }, depth);
        break;
      case "bulletList":
      case "orderedList": {
        let reference = "bullets";
        if (node.type === "orderedList") {
          reference = `numbers-${numbering.length}`;
          numbering.push({ reference, levels: levels("decimal", Number(node.attrs?.start ?? 1)) });
        }
        const level = Math.min(depth, MAX_LIST_LEVEL);
        for (const item of node.content ?? []) {
          item.content?.forEach((child, i) => {
            // Only an item's first paragraph carries the marker. The rest line up under it.
            const own =
              i === 0
                ? { numbering: { reference, level } }
                : { indent: { left: INDENT * (level + 1) } };
            visit(child, own, depth + 1);
          });
        }
        break;
      }
    }
  }
  for (const node of content.content ?? []) visit(node, {}, 0);

  return Packer.toBuffer(
    new Document({
      title: plain(title),
      creator: "Ajaia Docs",
      numbering: { config: numbering },
      styles: {
        default: {
          document: {
            run: { font: "Georgia", size: 23 },
            paragraph: { spacing: { after: 140, line: 300 } },
          },
          heading1: {
            run: { size: 40, bold: true },
            paragraph: { spacing: { before: 120, after: 160 } },
          },
          heading2: {
            run: { size: 30, bold: true },
            paragraph: { spacing: { before: 280, after: 120 } },
          },
          heading3: {
            run: { size: 25, bold: true },
            paragraph: { spacing: { before: 240, after: 100 } },
          },
        },
        paragraphStyles: [
          {
            id: "Quote",
            name: "Quote",
            basedOn: "Normal",
            run: { italics: false, color: "5F6358" },
            paragraph: { indent: { left: 400 } },
          },
        ],
      },
      sections: [{ children: paragraphs }],
    }),
  );
}
