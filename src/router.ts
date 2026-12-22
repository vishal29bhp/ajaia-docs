import { useSyncExternalStore } from "react";

// Two routes don't justify a routing library: "/" is the library, "/d/:id" a document.

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

export const documentPath = (id: string) => `/d/${id}`;

export function navigate(path: string) {
  window.history.pushState(null, "", path);
  for (const listener of listeners) listener();
}

/** The open document's id, or null in the library. */
export function useDocumentId(): string | null {
  const path = useSyncExternalStore(subscribe, () => window.location.pathname);
  return /^\/d\/([^/]+)\/?$/.exec(path)?.[1] ?? null;
}
