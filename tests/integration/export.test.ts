import mammoth from "mammoth";
import type { Agent, Response } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../../server/db";
import { exportFile } from "../../server/exportFile";
import { importFile } from "../../server/importFile";
import type { ExportFormat, RichTextNode } from "../../shared/types";
import { doc, signIn, startApp } from "../helpers";

const text = (value: string, ...marks: string[]): RichTextNode => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const paragraph = (...content: RichTextNode[]): RichTextNode => ({ type: "paragraph", content });
const item = (...content: RichTextNode[]): RichTextNode => ({ type: "listItem", content });

/** One of everything both formats can hold. */
const everything: RichTextNode = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1 }, content: [text("Launch plan")] },
    paragraph(
      text("Plain, "),
      text("bold", "bold"),
      text(", "),
      text("italic", "italic"),
      text(", "),
      text("under", "underline"),
      text(", "),
      text("struck", "strike"),
      text(" and "),
      text("two at once", "bold", "italic"),
      text("."),
    ),
    { type: "heading", attrs: { level: 2 }, content: [text("Steps")] },
    {
      type: "bulletList",
      content: [
        item(paragraph(text("One")), {
          type: "bulletList",
          content: [item(paragraph(text("Nested")))],
        }),
        item(paragraph(text("Two"))),
      ],
    },
    { type: "heading", attrs: { level: 3 }, content: [text("Order")] },
    {
      type: "orderedList",
      content: [item(paragraph(text("First"))), item(paragraph(text("Second")))],
    },
    { type: "blockquote", content: [paragraph(text("Quoted")), paragraph(text("Still quoted"))] },
    paragraph(text("Line one"), { type: "hardBreak" }, text("Line two")),
  ],
};

/** The content without attributes the editor fills in by default. */
const simplify = (node: RichTextNode): unknown => ({
  type: node.type,
  text: node.text,
  level: node.attrs?.level,
  marks: node.marks?.map((mark) => mark.type).sort(),
  content: node.content?.map(simplify),
});

const roundTrip = async (content: RichTextNode, format: ExportFormat) => {
  const { filename, data } = await exportFile("Round trip", content, format);
  return (await importFile(filename, data)).content;
};

describe("exporting", () => {
  it.each(["md", "docx"] as const)(
    "a .%s file imports back as the same document",
    async (format) => {
      expect(simplify(await roundTrip(everything, format))).toEqual(simplify(everything));
    },
  );

  it("keeps links, code, rules and numbering that starts elsewhere in Markdown", async () => {
    const link = { type: "link", attrs: { href: "https://example.com/a_(b)" } };
    const { data } = await exportFile(
      "x",
      {
        type: "doc",
        content: [
          paragraph({ type: "text", text: "a link", marks: [link] }, text(" x*y", "code")),
          { type: "horizontalRule" },
          { type: "codeBlock", attrs: { language: "js" }, content: [text("if (a < b) {\n```\n}")] },
          { type: "orderedList", attrs: { start: 9 }, content: [item(paragraph(text("nine")))] },
        ],
      },
      "md",
    );
    const { content } = await importFile("x.md", data);
    expect(content.content).toMatchObject([
      {
        content: [
          { text: "a link", marks: [link] },
          { text: " x*y", marks: [{ type: "code" }] },
        ],
      },
      { type: "horizontalRule" },
      { type: "codeBlock", attrs: { language: "js" }, content: [{ text: "if (a < b) {\n```\n}" }] },
      { type: "orderedList", attrs: { start: 9 } },
    ]);
  });

  it("keeps text that looks like formatting as plain text", async () => {
    const tricky = "# not *a* heading, <b>not bold</b> &amp; 1_000_000 [x](y) `z` \\ ~~no~~";
    for (const start of ["", "- ", "1. ", "> ", "+ "]) {
      const content = doc(start + tricky);
      expect(simplify(await roundTrip(content, "md"))).toEqual(simplify(content));
    }
  });

  it("keeps two paragraphs in one list item apart", async () => {
    const list: RichTextNode = {
      type: "doc",
      content: [
        {
          type: "bulletList",
          content: [item(paragraph(text("a")), paragraph(text("b"))), item(paragraph(text("c")))],
        },
      ],
    };
    expect(simplify(await roundTrip(list, "md"))).toEqual(simplify(list));
  });

  it("writes Word files with links, and restarts each numbered list", async () => {
    const numbers = (value: string): RichTextNode => ({
      type: "orderedList",
      content: [item(paragraph(text(value)))],
    });
    const { data } = await exportFile(
      "x",
      {
        type: "doc",
        content: [
          paragraph({
            type: "text",
            text: "site",
            marks: [{ type: "link", attrs: { href: "https://example.com/?a=1&b=2" } }],
          }),
          numbers("a"),
          paragraph(text("between \u0001 lists")),
          numbers("b"),
        ],
      },
      "docx",
    );
    const { value } = await mammoth.convertToHtml({ buffer: data });
    expect(value).toContain('<a href="https://example.com/?a=1&amp;b=2">site</a>');
    expect(value).toContain("<ol><li>a</li></ol><p>between  lists</p><ol><li>b</li></ol>");
  });
});

describe("downloading through the API", () => {
  let db: Db;
  let maya: Agent;
  let priya: Agent;
  let path: string;

  beforeAll(async () => {
    const started = await startApp();
    db = started.db;
    [maya, priya] = await Promise.all([signIn(started.app, "maya"), signIn(started.app, "priya")]);
    const { body } = await maya
      .post("/api/documents")
      .send({ title: 'Réunion: "Q3/Q4"', content: doc("Hello") })
      .expect(201);
    path = `/api/documents/${body.id}`;
    await maya.put(`${path}/shares/priya`).send({ role: "viewer" }).expect(200);
  });

  afterAll(() => db.close());

  const filename = (response: Response) =>
    decodeURIComponent(
      /filename\*=UTF-8''([^;]+)/.exec(response.headers["content-disposition"]!)![1]!,
    );

  it("sends a file with a safe name, also to a viewer", async () => {
    const markdown = await priya.get(`${path}/export?format=md`).expect(200);
    expect(markdown.headers["content-type"]).toMatch(/^text\/markdown/);
    expect(filename(markdown)).toBe("Réunion Q3 Q4.md");
    const word = await priya.get(`${path}/export?format=docx`).expect(200);
    expect(word.headers["content-type"]).toContain("wordprocessingml");
  });

  it("refuses other formats", async () => {
    await maya.get(`${path}/export?format=pdf`).expect(400);
    await maya.get(`${path}/export`).expect(400);
  });
});
