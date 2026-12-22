import { FileText, Trash2 } from "lucide-react";
import type { DocumentListItem } from "../shared/types";
import { AccessBadge } from "./AccessBadge";
import { Avatar } from "./Avatar";
import { DocumentLink } from "./DocumentLink";
import { formatWhen } from "./format";

interface Props {
  documents: DocumentListItem[];
  onDelete: (document: DocumentListItem) => void;
}

export function DocumentTable({ documents, onDelete }: Props) {
  return (
    <table className="documents">
      <thead>
        <tr>
          <th scope="col">Document</th>
          <th scope="col">Owner</th>
          <th scope="col">Your access</th>
          <th scope="col">Last edited</th>
          <th scope="col">
            <span className="visually-hidden">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {documents.map((doc) => (
          <tr key={doc.id}>
            <th scope="row">
              <DocumentLink id={doc.id} className="row-link">
                <FileText size={18} />
                <span className="document-name">{doc.title}</span>
              </DocumentLink>
            </th>
            <td>
              <span className="owner-cell">
                <Avatar user={doc.owner} />
                {doc.access === "owner" ? "You" : doc.owner.name}
              </span>
            </td>
            <td>
              <AccessBadge access={doc.access} />
              {doc.access === "owner" && doc.sharedWith > 0 && (
                <span className="muted small shared-count">Shared with {doc.sharedWith}</span>
              )}
            </td>
            <td className="muted">
              {formatWhen(doc.updatedAt)} by {doc.updatedBy}
            </td>
            <td>
              {doc.access === "owner" && (
                <button
                  className="icon-button"
                  aria-label={`Delete ${doc.title}`}
                  title="Delete"
                  onClick={() => onDelete(doc)}
                >
                  <Trash2 size={16} />
                </button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
