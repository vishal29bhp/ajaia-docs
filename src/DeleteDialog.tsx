import { useState } from "react";
import type { DocumentSummary } from "../shared/types";
import { api, errorMessage } from "./api";
import { Dialog } from "./Dialog";

interface Props {
  document: DocumentSummary;
  onClose: () => void;
  onDeleted: () => void;
}

export function DeleteDialog({ document: doc, onClose, onDeleted }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    try {
      await api.deleteDocument(doc.id);
      onDeleted();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const others = doc.sharedWith === 1 ? "person" : `${doc.sharedWith} people`;
  return (
    <Dialog title="Delete this document?" onClose={onClose}>
      <p>
        “{doc.title}” will be deleted for good
        {doc.sharedWith > 0 && `, including for the ${others} you shared it with`}.
      </p>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-actions">
        <button className="button" onClick={onClose}>
          Keep it
        </button>
        <button className="button danger" disabled={busy} onClick={() => void confirm()}>
          Delete
        </button>
      </div>
    </Dialog>
  );
}
