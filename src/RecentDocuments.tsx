import type { DocumentListItem } from "../shared/types";
import { AccessBadge } from "./AccessBadge";
import { Avatar } from "./Avatar";
import { DocumentLink } from "./DocumentLink";
import { formatWhen } from "./format";

/** The latest documents as cards, each with a miniature of its opening lines. */
export function RecentDocuments({ documents }: { documents: DocumentListItem[] }) {
  return (
    <section aria-labelledby="recent-heading">
      <h2 id="recent-heading">Recent</h2>
      <ul className="recent">
        {documents.map((doc) => (
          <li key={doc.id}>
            <DocumentLink id={doc.id}>
              <span className="cover">
                <AccessBadge access={doc.access} />
                <span className="sheet" aria-hidden="true">
                  {doc.preview.map((line, i) => (
                    <span key={i} className={line.kind}>
                      {line.text}
                    </span>
                  ))}
                </span>
              </span>
              <span className="recent-text">
                <span className="document-name">{doc.title}</span>
                <span className="muted small">{formatWhen(doc.updatedAt)}</span>
              </span>
              <Avatar user={doc.owner} />
            </DocumentLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
