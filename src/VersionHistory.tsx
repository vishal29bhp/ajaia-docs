import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useState } from "react";
import { documentExtensions } from "../shared/editorSchema";
import type {
  DocumentDetail,
  DocumentVersion,
  RichTextNode,
  VersionSummary,
} from "../shared/types";
import { api, errorMessage } from "./api";
import { Dialog } from "./Dialog";
import { formatMoment } from "./format";

interface Props {
  document: DocumentDetail;
  onClose: () => void;
  onRestored: (document: DocumentDetail) => void;
}

export function VersionHistory({ document: doc, onClose, onRestored }: Props) {
  const [versions, setVersions] = useState<VersionSummary[] | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [shown, setShown] = useState<DocumentVersion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listVersions(doc.id).then(
      (list) => {
        setVersions(list);
        setSelected(list[0]?.version ?? null);
      },
      (err: unknown) => setError(errorMessage(err)),
    );
  }, [doc.id]);

  useEffect(() => {
    if (selected === null) return;
    let current = true;
    api.getVersion(doc.id, selected).then(
      (version) => current && setShown(version),
      (err: unknown) => current && setError(errorMessage(err)),
    );
    return () => {
      current = false; // Another version was picked before this one arrived.
    };
  }, [doc.id, selected]);

  async function restore() {
    if (!shown) return;
    setBusy(true);
    setError(null);
    try {
      onRestored(await api.restoreVersion(doc.id, shown.version));
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const newest = versions?.[0]?.version;
  const ready = shown !== null && shown.version === selected;
  return (
    <Dialog title="Version history" wide onClose={onClose}>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="versions">
        <ul className="version-list" aria-label="Versions">
          {versions?.map(({ version, savedAt, savedBy }) => (
            <li key={version}>
              <button
                aria-current={version === selected || undefined}
                onClick={() => {
                  setError(null);
                  setSelected(version);
                }}
              >
                <strong>{version === newest ? "Current version" : formatMoment(savedAt)}</strong>
                <span className="muted small">
                  {savedBy}
                  {version === newest && `, ${formatMoment(savedAt)}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="version-content" role="region" aria-label="Selected version" tabIndex={0}>
          {ready ? (
            <ReadOnlyContent key={shown.version} content={shown.content} />
          ) : (
            !error && <p className="muted">Loading…</p>
          )}
        </div>
      </div>
      <div className="dialog-actions spread">
        <p className="muted small">
          {versions?.length === 1
            ? "Earlier versions appear here as the document changes."
            : "Restoring keeps the current version in this list, so you can go back."}
        </p>
        <button
          className="button primary"
          disabled={busy || !ready || selected === newest}
          onClick={() => void restore()}
        >
          Restore this version
        </button>
      </div>
    </Dialog>
  );
}

function ReadOnlyContent({ content }: { content: RichTextNode }) {
  const editor = useEditor({
    extensions: documentExtensions,
    content,
    editable: false,
    editorProps: { attributes: { "aria-label": "Version content", class: "page" } },
  });
  return <EditorContent editor={editor} />;
}
