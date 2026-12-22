import { FileUser, LayoutGrid, LogOut, type LucideIcon, Search, Users } from "lucide-react";
import { type DragEvent, useEffect, useRef, useState } from "react";
import {
  type DocumentListItem,
  IMPORT_EXTENSIONS,
  type ImportResult,
  MAX_IMPORT_BYTES,
  type User,
} from "../shared/types";
import { api, errorMessage } from "./api";
import { Avatar } from "./Avatar";
import { DeleteDialog } from "./DeleteDialog";
import { documentsInView, type LibraryView, searchDocuments } from "./documentList";
import { DocumentTable } from "./DocumentTable";
import { FolderArt } from "./FolderArt";
import { Logo } from "./Logo";
import { RecentDocuments } from "./RecentDocuments";
import { documentPath, navigate } from "./router";

interface Props {
  user: User;
  onImported: (result: ImportResult) => void;
  onSignedOut: () => void;
}

const VIEWS: { id: LibraryView; label: string; Icon: LucideIcon; empty: string }[] = [
  {
    id: "all",
    label: "Overview",
    Icon: LayoutGrid,
    empty: "No documents yet. Start a new one or import a file.",
  },
  {
    id: "owned",
    label: "My documents",
    Icon: FileUser,
    empty: "You haven't created anything yet. Start a new document from the overview.",
  },
  {
    id: "shared",
    label: "Shared with me",
    Icon: Users,
    empty: "Nothing has been shared with you yet.",
  },
];

const RECENT_COUNT = 4;

export function Library({ user, onImported, onSignedOut }: Props) {
  const [documents, setDocuments] = useState<DocumentListItem[] | null>(null);
  const [viewId, setViewId] = useState<LibraryView>("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<"create" | "import" | null>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<DocumentListItem | null>(null);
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

  function importFile(file: File | undefined) {
    if (!file || busy) return;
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

  const view = VIEWS.find(({ id }) => id === viewId) ?? VIEWS[0]!;
  const searching = query.trim() !== "";
  const listed = searchDocuments(documentsInView(documents ?? [], viewId), query);
  const showOverview = viewId === "all" && !searching;
  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");

  return (
    <div
      className="frame"
      onDragOver={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setDragging(false);
        importFile(event.dataTransfer.files[0]);
      }}
    >
      <aside className="sidebar">
        <Logo />
        <label className="search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search documents"
            placeholder="Search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <nav aria-label="Library">
          {VIEWS.map(({ id, label, Icon }) => (
            <button
              key={id}
              className="nav-item"
              aria-current={viewId === id ? "page" : undefined}
              onClick={() => setViewId(id)}
            >
              <Icon size={17} />
              {label}
              {documents && <span className="count">{documentsInView(documents, id).length}</span>}
            </button>
          ))}
        </nav>
        <div className="account">
          <Avatar user={user} />
          <span className="account-text">
            <strong>{user.name}</strong>
            <span className="muted small">{user.email}</span>
          </span>
          <button
            className="icon-button"
            aria-label="Sign out"
            title="Sign out"
            onClick={() => void signOut()}
          >
            <LogOut size={17} />
          </button>
        </div>
      </aside>

      <main className="panel">
        <header className="panel-header">
          <h1>{view.label}</h1>
        </header>
        <div className="panel-body">
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}

          {showOverview && (
            <section aria-labelledby="actions-heading">
              <h2 id="actions-heading">Quick actions</h2>
              <div className="actions">
                <button className="action" disabled={busy !== null} onClick={() => void create()}>
                  <FolderArt palette="forest" mark="M12 5v14M5 12h14" />
                  <strong>{busy === "create" ? "Creating…" : "New document"}</strong>
                  <span>Start from a blank page</span>
                </button>
                <button
                  className={dragging ? "action dragging" : "action"}
                  disabled={busy !== null}
                  onClick={() => fileInput.current?.click()}
                >
                  <FolderArt palette="sky" mark="M12 16V5M7 9.500 12 4.500l5 5M5 19.500h14" />
                  <strong>{busy === "import" ? "Importing…" : "Import or drop a file"}</strong>
                  <span>.txt, .md or .docx, up to 2 MB</span>
                </button>
                <button className="action" onClick={() => setViewId("shared")}>
                  <FolderArt
                    palette="coral"
                    mark="M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7M2.500 20v-1.500a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5V20M16 4.200a3.500 3.500 0 0 1 0 6.600M21.500 20v-1.500a5 5 0 0 0-3.500-4.800"
                  />
                  <strong>Shared with you</strong>
                  <span>Documents from your team</span>
                </button>
              </div>
            </section>
          )}
          <input
            ref={fileInput}
            type="file"
            hidden
            aria-label="File to import"
            accept={IMPORT_EXTENSIONS.join(",")}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = ""; // So choosing the same file again still fires a change.
              importFile(file);
            }}
          />

          {documents === null ? (
            !error && <p className="muted">Loading documents…</p>
          ) : (
            <>
              {showOverview && listed.length > 0 && (
                <RecentDocuments documents={listed.slice(0, RECENT_COUNT)} />
              )}
              <section aria-label={searching ? "Search results" : "All documents"}>
                {(showOverview || searching) && (
                  <h2>{searching ? "Search results" : "Documents"}</h2>
                )}
                {listed.length > 0 ? (
                  <DocumentTable documents={listed} onDelete={setDeleting} />
                ) : (
                  <p className="empty">
                    {searching ? `Nothing matches “${query.trim()}”.` : view.empty}
                  </p>
                )}
              </section>
            </>
          )}
        </div>
      </main>

      {deleting && (
        <DeleteDialog
          document={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDocuments((current) => current?.filter((d) => d.id !== deleting.id) ?? null);
            setDeleting(null);
          }}
        />
      )}
    </div>
  );
}
