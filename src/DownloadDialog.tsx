import { FileText, Hash } from "lucide-react";
import { useState } from "react";
import type { DocumentSummary, ExportFormat } from "../shared/types";
import { api, errorMessage } from "./api";
import { Dialog } from "./Dialog";
import { saveFile } from "./saveFile";

const FORMATS = [
  { format: "docx", name: "Word (.docx)", hint: "For Word, Google Docs or Pages", Icon: FileText },
  { format: "md", name: "Markdown (.md)", hint: "Plain text with formatting marks", Icon: Hash },
] as const;

export function DownloadDialog(props: { document: DocumentSummary; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download(format: ExportFormat) {
    setBusy(true);
    setError(null);
    try {
      saveFile(await api.exportDocument(props.document.id, format), props.document.title, format);
      props.onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Dialog title="Download a copy" onClose={props.onClose}>
      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}
      <div className="download-options">
        {FORMATS.map(({ format, name, hint, Icon }) => (
          <button key={format} disabled={busy} onClick={() => void download(format)}>
            <Icon size={20} />
            <span>
              <strong>{name}</strong>
              <span className="muted small">{hint}</span>
            </span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}
