import { describe, expect, it } from "vitest";
import { emptyContent, parseContent } from "../../server/content";
import { doc } from "../helpers";

describe("parseContent", () => {
  it("accepts supported content unchanged", () => {
    const content = doc("Hello", [{ type: "bold" }, { type: "italic" }]);
    expect(parseContent(content)).toEqual(content);
    expect(parseContent(emptyContent())).toEqual(emptyContent());
  });

  it("drops attributes the format doesn't define", () => {
    const content = parseContent({
      type: "doc",
      content: [{ type: "paragraph", attrs: { onclick: "evil()" } }],
    });
    expect(JSON.stringify(content)).not.toContain("onclick");
  });

  it.each([
    ["nothing", null],
    ["a string", "<p>Hello</p>"],
    ["a node that isn't a document", { type: "paragraph" }],
    ["an unknown node", { type: "doc", content: [{ type: "iframe" }] }],
    ["an unknown mark", doc("x", [{ type: "script" }])],
    ["a list item outside a list", { type: "doc", content: [{ type: "listItem" }] }],
    ["a document with no blocks", { type: "doc", content: [] }],
  ])("rejects %s", (_name, input) => {
    expect(() => parseContent(input)).toThrow(/format/);
  });

  it.each(["https://a.example", "http://a.example", "mailto:a@b.example"])("keeps %s", (href) => {
    expect(JSON.stringify(parseContent(doc("x", [{ type: "link", attrs: { href } }])))).toContain(
      href,
    );
  });

  it.each([
    "javascript:alert(1)",
    " javascript:alert(1)",
    "data:text/html,x",
    "//evil.example",
    "",
  ])("rejects a link to %j", (href) => {
    expect(() => parseContent(doc("x", [{ type: "link", attrs: { href } }]))).toThrow();
  });
});
