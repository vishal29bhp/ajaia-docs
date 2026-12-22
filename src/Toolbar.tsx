import { type Editor, useEditorState } from "@tiptap/react";
import {
  Bold,
  Italic,
  List,
  ListOrdered,
  type LucideIcon,
  Quote,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
} from "lucide-react";

const isMac = /Mac|iPhone|iPad/.test(navigator.userAgent);
const shortcut = (keys: string) => (isMac ? `⌘${keys}` : `Ctrl+${keys}`);

export function Toolbar({ editor }: { editor: Editor }) {
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
      blockquote: e.isActive("blockquote"),
      heading: ([1, 2, 3] as const).find((level) => e.isActive("heading", { level })) ?? 0,
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();

  const button = (
    label: string,
    Icon: LucideIcon,
    onClick: () => void,
    options: { pressed?: boolean; disabled?: boolean; keys?: string } = {},
  ) => (
    <button
      type="button"
      className="icon-button"
      aria-label={label}
      aria-pressed={options.pressed}
      disabled={options.disabled}
      title={options.keys ? `${label} (${shortcut(options.keys)})` : label}
      // Keeps the text selection while the button is pressed.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      <Icon size={17} />
    </button>
  );

  return (
    <div className="toolbar" role="toolbar" aria-label="Formatting">
      {button("Undo", Undo2, () => chain().undo().run(), { disabled: !active.canUndo, keys: "Z" })}
      {button("Redo", Redo2, () => chain().redo().run(), {
        disabled: !active.canRedo,
        keys: "Shift+Z",
      })}
      <span className="divider" />
      <select
        aria-label="Text style"
        value={active.heading}
        onChange={(event) => {
          const level = Number(event.target.value);
          if (level === 0) chain().setParagraph().run();
          else
            chain()
              .setHeading({ level: level as 1 | 2 | 3 })
              .run();
        }}
      >
        <option value={0}>Normal text</option>
        <option value={1}>Heading 1</option>
        <option value={2}>Heading 2</option>
        <option value={3}>Heading 3</option>
      </select>
      <span className="divider" />
      {button("Bold", Bold, () => chain().toggleBold().run(), { pressed: active.bold, keys: "B" })}
      {button("Italic", Italic, () => chain().toggleItalic().run(), {
        pressed: active.italic,
        keys: "I",
      })}
      {button("Underline", Underline, () => chain().toggleUnderline().run(), {
        pressed: active.underline,
        keys: "U",
      })}
      {button("Strikethrough", Strikethrough, () => chain().toggleStrike().run(), {
        pressed: active.strike,
        keys: "Shift+S",
      })}
      <span className="divider" />
      {button("Bulleted list", List, () => chain().toggleBulletList().run(), {
        pressed: active.bulletList,
        keys: "Shift+8",
      })}
      {button("Numbered list", ListOrdered, () => chain().toggleOrderedList().run(), {
        pressed: active.orderedList,
        keys: "Shift+7",
      })}
      {button("Quote", Quote, () => chain().toggleBlockquote().run(), {
        pressed: active.blockquote,
        keys: "Shift+B",
      })}
    </div>
  );
}
