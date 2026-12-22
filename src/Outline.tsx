import { type Editor, useEditorState } from "@tiptap/react";

/** The document's headings. Choosing one scrolls to it. */
export function Outline({ editor }: { editor: Editor }) {
  const headings = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const found: { position: number; level: number; text: string }[] = [];
      e.state.doc.descendants((node, position) => {
        if (node.type.name === "heading" && node.textContent.trim()) {
          found.push({ position, level: Number(node.attrs.level), text: node.textContent });
        }
        return !node.isTextblock;
      });
      return found;
    },
  });

  return (
    <nav className="outline" aria-label="Outline">
      <h2>Outline</h2>
      {headings.length === 0 && <p className="muted small">Headings you add appear here.</p>}
      {headings.map(({ position, level, text }) => (
        <button
          key={position}
          className={`level-${level}`}
          onClick={() => {
            const element = editor.view.nodeDOM(position);
            if (element instanceof HTMLElement) element.scrollIntoView({ block: "start" });
          }}
        >
          {text}
        </button>
      ))}
    </nav>
  );
}
