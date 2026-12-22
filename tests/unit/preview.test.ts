import { describe, expect, it } from "vitest";
import { buildPreview } from "../../server/preview";
import type { RichTextNode } from "../../shared/types";

const block = (type: string, text: string): RichTextNode => ({
  type,
  content: [{ type: "text", text }],
});

describe("buildPreview", () => {
  it("labels headings, text and list items, and skips empty lines", () => {
    const blocks: RichTextNode[] = [
      block("heading", "Title"),
      { type: "paragraph" },
      block("paragraph", "Intro"),
      { type: "bulletList", content: [{ type: "listItem", content: [block("paragraph", "One")] }] },
      { type: "blockquote", content: [block("paragraph", "Quoted")] },
    ];
    expect(buildPreview({ type: "doc", content: blocks })).toEqual([
      { kind: "heading", text: "Title" },
      { kind: "text", text: "Intro" },
      { kind: "item", text: "One" },
      { kind: "text", text: "Quoted" },
    ]);
  });

  it("stays small however long the document is", () => {
    const content = Array.from({ length: 50 }, () => block("paragraph", "x".repeat(5000)));
    const preview = buildPreview({ type: "doc", content });
    expect(preview).toHaveLength(8);
    expect(preview[0]?.text).toHaveLength(90);
  });
});
