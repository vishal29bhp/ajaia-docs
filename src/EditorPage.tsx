import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor } from "@tiptap/react";
import { ArrowLeft, Download, Eye, History, Users } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { documentExtensions } from "../shared/editorSchema";
import { type DocumentDetail, MAX_TITLE_LENGTH, type RichTextNode } from "../shared/types";
import { AccessBadge } from "./AccessBadge";
import { api, errorMessage } from "./api";
import { Avatar } from "./Avatar";
import { Dialog } from "./Dialog";
import { DownloadDialog } from "./DownloadDialog";
import { Logo } from "./Logo";
import { Outline } from "./Outline";
import { documentPath, navigate } from "./router";
import { ShareDialog } from "./ShareDialog";
import { Toolbar } from "./Toolbar";
import { type SaveState, useAutosave } from "./useAutosave";
import { VersionHistory } from "./VersionHistory";

export function EditorPage({ id, importWarnings }: { id: string; importWarnings: string[] }) {
  const [document, setDocument] = useState<DocumentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getDocument(id).then(setDocument, (err: unknown) => setError(errorMessage(err)));
  }, [id]);

  if (error) {
    return (
      <div className="page-status" role="alert">
        <p>{error}</p>
        <button className="button" onClick={() => navigate("/")}>
          Back to documents
        </button>
      </div>
    );
  }
  if (!document) return <p className="page-status">Opening document…</p>;
  return <DocumentEditor initial={document} importWarnings={importWarnings} />;
}

interface EditorProps {
  initial: DocumentDetail;
  importWarnings: string[];
}

function DocumentEditor({ initial, importWarnings }: EditorProps) {
  // Everything about the document except its content, which the editor holds.
  const [meta, setMeta] = useState(initial);
  const [dialog, setDialog] = useState<"share" | "leave" | "history" | "download" | null>(null);
  const closeDialog = () => setDialog(null);
  const [warnings, setWarnings] = useState(importWarnings);
  const [actionError, setActionError] = useState<string | null>(null);

  const editor = useEditor({
    extensions: [...documentExtensions, Placeholder.configure({ placeholder: "Start writing…" })],
    content: initial.content,
    editable: initial.access !== "viewer",
    editorProps: { attributes: { "aria-label": "Document content", class: "page" } },
  });

  const { state, flush, loadLatest, adopt } = useAutosave(editor, initial, setMeta);
  const canEdit = meta.access !== "viewer";
  const blocked = state.status === "blocked";

  useEffect(() => {
    editor.setEditable(canEdit && !blocked, false);
  }, [editor, canEdit, blocked]);

  useEffect(() => {
    window.document.title = `${meta.title} · Ajaia Docs`;
  }, [meta.title]);

  const attempt = useCallback(async (action: () => Promise<void>) => {
    setActionError(null);
    try {
      await action();
    } catch (err) {
      setActionError(errorMessage(err));
    }
  }, []);

  const rename = (title: string) =>
    attempt(async () => setMeta(await api.renameDocument(meta.id, title)));

  const keepAsCopy = () =>
    attempt(async () => {
      const copy = await api.createDocument({
        title: `${meta.title} (my copy)`.slice(-MAX_TITLE_LENGTH),
        content: editor.getJSON() as RichTextNode,
      });
      navigate(documentPath(copy.id));
    });

  async function leave() {
    if (await flush()) navigate("/");
    else setDialog("leave");
  }

  /** History and downloads come from the server, so what was just typed has to be there first. */
  const openSaved = (next: "history" | "download") =>
    attempt(async () => {
      if (await flush()) setDialog(next);
      else setActionError("Your latest changes aren't saved yet, so this has to wait.");
    });

  return (
    <div className="frame">
      <aside className="sidebar">
        <Logo />
        <button className="nav-item" onClick={() => void leave()}>
          <ArrowLeft size={17} />
          Back to documents
        </button>
        <Outline editor={editor} />
        <div className="account">
          <Avatar user={meta.owner} />
          <span className="account-text">
            <strong>{meta.owner.name}</strong>
            <span className="muted small">Owner</span>
          </span>
        </div>
      </aside>

      <main className="panel">
        <header className="panel-header">
          <TitleField title={meta.title} readOnly={!canEdit || blocked} onRename={rename} />
          {canEdit && <SaveStatus state={state} onRetry={() => void flush()} />}
          {canEdit && (
            <button
              className="button quiet"
              aria-label="Version history"
              title="Version history"
              onClick={() => void openSaved("history")}
            >
              <History size={17} /> <span className="button-text">History</span>
            </button>
          )}
          <button
            className="button quiet"
            aria-label="Download"
            title="Download"
            onClick={() => void openSaved("download")}
          >
            <Download size={17} /> <span className="button-text">Download</span>
          </button>
          {meta.access === "owner" ? (
            <button className="button primary" onClick={() => setDialog("share")}>
              <Users size={16} /> Share{meta.sharedWith > 0 && ` (${meta.sharedWith})`}
            </button>
          ) : (
            <AccessBadge access={meta.access} />
          )}
        </header>

        {canEdit ? (
          <Toolbar editor={editor} />
        ) : (
          <p className="view-only">
            <Eye size={16} /> You can read this document. Ask {meta.owner.name} if you need to edit
            it.
          </p>
        )}

        {state.status === "blocked" && (
          <div className="banner" role="alert">
            <p>
              <strong>{state.message}</strong>{" "}
              {state.reason === "conflict"
                ? "Your latest changes aren't saved here. Keep them as a separate document, or drop them and load the newer version."
                : "You can keep the text on this page as a document of your own."}
            </p>
            <button className="button primary" onClick={() => void keepAsCopy()}>
              Keep mine as a copy
            </button>
            {state.reason === "conflict" && (
              <button className="button" onClick={() => void attempt(loadLatest)}>
                Load newer version
              </button>
            )}
          </div>
        )}
        {actionError && (
          <div className="banner" role="alert">
            <p>{actionError}</p>
            <button className="button" onClick={() => setActionError(null)}>
              Dismiss
            </button>
          </div>
        )}
        {warnings.length > 0 && (
          <div className="banner" role="status">
            <p>
              <strong>Imported.</strong> {warnings.join(" ")}
            </p>
            <button className="button" onClick={() => setWarnings([])}>
              Dismiss
            </button>
          </div>
        )}

        <div className="desk">
          <EditorContent editor={editor} />
        </div>
      </main>

      {dialog === "share" && (
        <ShareDialog
          document={meta}
          onClose={closeDialog}
          onChanged={(sharedWith) => setMeta((current) => ({ ...current, sharedWith }))}
        />
      )}
      {dialog === "history" && (
        <VersionHistory
          document={meta}
          onClose={closeDialog}
          onRestored={(restored) => {
            adopt(restored);
            closeDialog();
          }}
        />
      )}
      {dialog === "download" && <DownloadDialog document={meta} onClose={closeDialog} />}
      {dialog === "leave" && (
        <Dialog title="Leave without saving?" onClose={closeDialog}>
          <p>Your latest changes to this document haven't been saved. Leaving will lose them.</p>
          <div className="dialog-actions">
            <button className="button" onClick={closeDialog}>
              Stay here
            </button>
            <button className="button danger" onClick={() => navigate("/")}>
              Leave anyway
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function TitleField(props: {
  title: string;
  readOnly: boolean;
  onRename: (title: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  async function commit() {
    const next = draft?.trim();
    if (next && next !== props.title) await props.onRename(next);
    setDraft(null); // An empty title falls back to the last saved one.
  }

  if (props.readOnly) return <h1 className="title-field">{props.title}</h1>;
  return (
    <>
      <h1 className="visually-hidden">{props.title}</h1>
      <input
        className="title-field"
        aria-label="Document title"
        maxLength={MAX_TITLE_LENGTH}
        value={draft ?? props.title}
        onFocus={(event) => event.target.select()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={() => void commit()}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setDraft(null);
        }}
      />
    </>
  );
}

function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state.status === "retrying") {
    return (
      <span className="save-status failing" role="status">
        Not saved. {state.message}{" "}
        <button className="link-button" onClick={onRetry}>
          Retry now
        </button>
      </span>
    );
  }
  const label = { saved: "Saved", unsaved: "Editing…", saving: "Saving…", blocked: "Not saved" };
  return (
    <span className="save-status" role="status">
      {label[state.status]}
    </span>
  );
}
