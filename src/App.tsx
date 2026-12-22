import { useCallback, useEffect, useState } from "react";
import type { ImportResult, User } from "../shared/types";
import { api, errorMessage, RequestError } from "./api";
import { EditorPage } from "./EditorPage";
import { Library } from "./Library";
import { documentPath, navigate, useDocumentId } from "./router";
import { SignIn } from "./SignIn";

type Session =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; user: User | null };

export function App() {
  const documentId = useDocumentId();
  const [session, setSession] = useState<Session>({ status: "loading" });
  const [imported, setImported] = useState<ImportResult | null>(null);

  const loadSession = useCallback(async () => {
    setSession({ status: "loading" });
    try {
      setSession({ status: "ready", user: await api.me() });
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) {
        setSession({ status: "ready", user: null });
      } else {
        setSession({ status: "error", message: errorMessage(err) });
      }
    }
  }, []);

  useEffect(() => void loadSession(), [loadSession]);

  if (session.status === "loading") return <p className="page-status">Loading…</p>;
  if (session.status === "error") {
    return (
      <div className="page-status" role="alert">
        <p>{session.message}</p>
        <button className="button" onClick={() => void loadSession()}>
          Try again
        </button>
      </div>
    );
  }
  if (!session.user) {
    return <SignIn onSignedIn={(user) => setSession({ status: "ready", user })} />;
  }
  if (documentId) {
    return (
      <EditorPage
        key={documentId}
        id={documentId}
        importWarnings={imported?.document.id === documentId ? imported.warnings : []}
      />
    );
  }
  return (
    <Library
      user={session.user}
      onImported={(result) => {
        setImported(result);
        navigate(documentPath(result.document.id));
      }}
      onSignedOut={() => setSession({ status: "ready", user: null })}
    />
  );
}
