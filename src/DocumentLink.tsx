import type { ReactNode } from "react";
import { documentPath, navigate } from "./router";

/** Opens a document without a page load, and still allows opening it in a new tab. */
export function DocumentLink(props: { id: string; className?: string; children: ReactNode }) {
  return (
    <a
      className={props.className}
      href={documentPath(props.id)}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        navigate(documentPath(props.id));
      }}
    >
      {props.children}
    </a>
  );
}
