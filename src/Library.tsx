import { FilePlus, FileUp, Trash2 } from "lucide-react";
import { type ChangeEvent, useEffect, useRef, useState } from "react";
import {
  type DocumentSummary,
  IMPORT_EXTENSIONS,
  type ImportResult,
  MAX_IMPORT_BYTES,
  type User,
} from "../shared/types";
import { api, errorMessage } from "./api";
import { Avatar } from "./Avatar";
import { Dialog } from "./Dialog";
import { formatWhen } from "./format";
import { documentPath, navigate } from "./router";

interface Props {
  user: User;
  onImported: (result: ImportResult) => void;
  onSignedOut: () => void;
}

export function Library({ user, onImported, onSignedOut }: Props) {
  const [documents, setDocuments] = useState<DocumentSummary[] | null>(null);
  const [busy, setBusy] = useState<"create" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DocumentSummary | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    document.title = "Ajaia Docs";
    const refresh = () =>
      api.listDocuments().then(setDocuments, (err: unknown) => setError(errorMessage(err)));
    void refresh();
    // Something may have been shared while this tab was in the background.
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  async function run(kind: "create" | "import", action: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  const create = () =>
    run("create", async () => navigate(documentPath((await api.createDocument()).id)));

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // So choosing the same file again still fires a change.
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      setError(`${file.name} is larger than the 2 MB limit.`);
      return;
    }
    void run("import", async () => onImported(await api.importFile(file)));
  }

  async function signOut() {
    try {
      await api.signOut();
      onSignedOut();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const owned = documents?.filter((d) => d.access === "owner") ?? [];
  const shared = documents?.filter((d) => d.access !== "owner") ?? [];

  return (
    <>
      <header className="library-bar">
        <span className="brand">Ajaia Docs</span>
        <span className="account">
          <Avatar user={user} />
          <span className="account-name">{user.name}</span>
          <button className="button quiet" onClick={() => void signOut()}>
            Sign out
          </button>
        </span>
      </header>

      <main className="library">
        <div className="library-actions">
          <h1>Documents</h1>
          <div className="import">
            <button
              className="button"
              disabled={busy !== null}
              aria-describedby="import-hint"
              onClick={() => fileInput.current?.click()}
            >
              <FileUp size={16} /> {busy === "import" ? "Importing…" : "Import file"}
            </button>
            <input
              ref={fileInput}
              type="file"
              hidden
              aria-label="File to import"
              accept={IMPORT_EXTENSIONS.join(",")}
              onChange={chooseFile}
            />
            <button className="button primary" disabled={busy !== null} onClick={() => void create()}>
              <FilePlus size={16} /> New document
            </button>
          </div>
          <p id="import-hint" className="muted small">
            Import .txt, .md or .docx, up to 2 MB. Each file becomes a new document.
          </p>
        </div>

        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}

        {documents === null ? (
          !error && <p className="muted">Loading documents…</p>
        ) : (
          <>
            <DocumentSection
              title="Owned by me"
              empty="You haven't created anything yet. Start a new document or import a file."
              documents={owned}
              onDelete={setDeleting}
            />
            <DocumentSection
              title="Shared with me"
              empty="Nothing has been shared with you yet."
              documents={shared}
            />
          </>
        )}
      </main>

      {deleting && (
        <DeleteDialog
          document={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDocuments((all) => all?.filter((d) => d.id !== deleting.id) ?? null);
            setDeleting(null);
          }}
        />
      )}
    </>
  );
}

function DocumentSection(props: {
  title: string;
  empty: string;
  documents: DocumentSummary[];
  onDelete?: (document: DocumentSummary) => void;
}) {
  return (
    <section className="document-section" aria-label={props.title}>
      <h2>
        {props.title} <span className="count">{props.documents.length}</span>
      </h2>
      {props.documents.length === 0 ? (
        <p className="muted">{props.empty}</p>
      ) : (
        <ul>
          {props.documents.map((doc) => (
            <li key={doc.id}>
              <a
                href={documentPath(doc.id)}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey) return;
                  event.preventDefault();
                  navigate(documentPath(doc.id));
                }}
              >
                <span className="document-title">{doc.title}</span>
                <span className="document-people">
                  <People document={doc} />
                </span>
                <span className="document-when muted">
                  {formatWhen(doc.updatedAt)} by {doc.updatedBy}
                </span>
              </a>
              {props.onDelete && (
                <button
                  className="icon-button"
                  aria-label={`Delete ${doc.title}`}
                  title="Delete"
                  onClick={() => props.onDelete?.(doc)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function People({ document: doc }: { document: DocumentSummary }) {
  if (doc.access !== "owner") {
    return (
      <>
        <Avatar user={doc.owner} />
        {doc.owner.name}
        <span className="badge">{doc.access === "editor" ? "Can edit" : "View only"}</span>
      </>
    );
  }
  if (doc.sharedWith === 0) return <span className="muted">Only you</span>;
  return (
    <>
      Shared with {doc.sharedWith} {doc.sharedWith === 1 ? "person" : "people"}
    </>
  );
}

function DeleteDialog(props: {
  document: DocumentSummary;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const { title, sharedWith, id } = props.document;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    try {
      await api.deleteDocument(id);
      props.onDeleted();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Delete this document?" onClose={props.onClose}>
      <p>
        “{title}” will be deleted for good
        {sharedWith > 0 && `, including for the ${sharedWith === 1 ? "person" : `${sharedWith} people`} you shared it with`}
        .
      </p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button className="button" onClick={props.onClose}>
          Keep it
        </button>
        <button className="button danger" disabled={busy} onClick={() => void confirm()}>
          Delete
        </button>
      </div>
    </Dialog>
  );
}
