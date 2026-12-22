import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { describe, expect, it } from "vitest";
import { importFile } from "../../server/importFile";

const nodeTypes = (content: { content?: { type: string }[] }) =>
  content.content?.map((n) => n.type);

describe("importing files", () => {
  it("turns Markdown into formatted content and reports what it dropped", async () => {
    const markdown = [
      "# Title",
      "Some **bold** and *italic* text with a [link](https://example.com).",
      "- one\n- two",
      "1. first",
      "![chart](chart.png)",
      "| a | b |\n|---|---|\n| 1 | 2 |",
    ].join("\n\n");
    const result = await importFile("Q3 notes.md", Buffer.from(markdown));

    expect(result.title).toBe("Q3 notes");
    expect(nodeTypes(result.content)?.slice(0, 4)).toEqual([
      "heading",
      "paragraph",
      "bulletList",
      "orderedList",
    ]);
    const json = JSON.stringify(result.content);
    expect(json).toContain('"bold"');
    expect(json).toContain("https://example.com");
    expect(result.warnings).toHaveLength(2);
  });

  it("drops scripts and unsafe links from embedded HTML", async () => {
    const markdown =
      'Hello <script>alert("x")</script><b onclick="evil()">there</b> [bad](javascript:alert(1))';
    const json = JSON.stringify((await importFile("a.md", Buffer.from(markdown))).content);
    expect(json).toContain("there");
    expect(json).not.toMatch(/script|onclick|evil/);
  });

  it("keeps headings, bold and underline from Word files", async () => {
    const file = new Document({
      sections: [
        {
          children: [
            new Paragraph({ text: "Report", heading: HeadingLevel.HEADING_1 }),
            new Paragraph({
              children: [
                new TextRun({ text: "Bold", bold: true }),
                new TextRun({ text: "Under", underline: {} }),
              ],
            }),
          ],
        },
      ],
    });
    const { content } = await importFile("report.docx", await Packer.toBuffer(file));
    expect(content.content).toMatchObject([
      { type: "heading", attrs: { level: 1 } },
      {
        type: "paragraph",
        content: [
          { text: "Bold", marks: [{ type: "bold" }] },
          { text: "Under", marks: [{ type: "underline" }] },
        ],
      },
    ]);
  });

  it("keeps paragraphs and line breaks from text files, without reading them as markup", async () => {
    const { content } = await importFile("n.txt", Buffer.from("one\ntwo\r\n\r\n<b>three</b>"));
    expect(content.content).toMatchObject([
      { content: [{ text: "one" }, { type: "hardBreak" }, { text: "two" }] },
      { content: [{ text: "<b>three</b>" }] },
    ]);
  });

  it("accepts an empty file and rejects unsupported or unreadable ones", async () => {
    expect(nodeTypes((await importFile("empty.md", Buffer.from(""))).content)).toEqual([
      "paragraph",
    ]);
    await expect(importFile("photo.png", Buffer.from("x"))).rejects.toThrow(
      /Only .txt, .md and .docx/,
    );
    await expect(importFile("binary.txt", Buffer.from([0xff, 0xfe, 0x00]))).rejects.toThrow(
      /UTF-8/,
    );
    await expect(importFile("fake.docx", Buffer.from("not a zip"))).rejects.toThrow(
      /couldn't be read/,
    );
  });
});
