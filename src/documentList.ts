import type { DocumentListItem } from "../shared/types";

export type LibraryView = "all" | "owned" | "shared";

/** Documents whose title or owner contains every word of the search, in any order. */
export function searchDocuments(documents: DocumentListItem[], query: string): DocumentListItem[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return documents.filter((doc) => {
    const text = `${doc.title} ${doc.owner.name}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

export function documentsInView(
  documents: DocumentListItem[],
  view: LibraryView,
): DocumentListItem[] {
  if (view === "all") return documents;
  return documents.filter((doc) => (doc.access === "owner") === (view === "owned"));
}
