import { defaultMarkdownSerializer, MarkdownSerializer } from "prosemirror-markdown";
import type { RichTextNode } from "../shared/types.js";
import { schema } from "./content.js";

const { nodes, marks } = defaultMarkdownSerializer;

/** The standard Markdown rules under the editor's names, plus the two formats it adds. */
const serializer = new MarkdownSerializer(
  {
    paragraph: nodes.paragraph!,
    text: nodes.text!,
    heading: nodes.heading!,
    blockquote: nodes.blockquote!,
    horizontalRule: nodes.horizontal_rule!,
    hardBreak: nodes.hard_break!,
    listItem: nodes.list_item!,
    bulletList: (state, node) => state.renderList(node, "  ", () => "- "),
    orderedList: (state, node) => {
      const start = Number(node.attrs.start ?? 1);
      const width = String(start + node.childCount - 1).length + 2;
      state.renderList(node, " ".repeat(width), (i) => `${start + i}. `.padEnd(width));
    },
    codeBlock: (state, node) => {
      const longest = Math.max(
        2,
        ...(node.textContent.match(/`+/g) ?? []).map((run) => run.length),
      );
      const fence = "`".repeat(longest + 1);
      state.write(`${fence}${node.attrs.language ?? ""}\n`);
      state.text(node.textContent, false);
      state.write("\n");
      state.write(fence);
      state.closeBlock(node);
    },
  },
  {
    bold: marks.strong!,
    italic: marks.em!,
    code: marks.code!,
    link: marks.link!,
    strike: { open: "~~", close: "~~", mixable: true, expelEnclosingWhitespace: true },
    // Markdown has no underline of its own, but allows HTML, and the importer reads it back.
    underline: { open: "<u>", close: "</u>", mixable: true, expelEnclosingWhitespace: true },
  },
  // Text that looks like HTML has to stay text.
  { escapeExtraCharacters: /[<&]/g },
);

export function toMarkdown(content: RichTextNode): string {
  const document = schema.nodeFromJSON(content);
  // Without blank lines between list items, a second paragraph in an item would join the first.
  let tightLists = true;
  document.descendants((node) => {
    if (node.type.name !== "listItem") return;
    node.forEach((child, _offset, i) => {
      if (i > 0 && !child.type.name.endsWith("List")) tightLists = false;
    });
  });
  return `${serializer.serialize(document, { tightLists })}\n`;
}
