import type { Extensions } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";

/** Link targets we store or render. Anything else (javascript:, data:, ...) is refused. */
export const SAFE_LINK = /^(https?:|mailto:)/i;

/**
 * The document format. The browser editor, the importer and the server's validation
 * all build from this one list, so they cannot disagree about what a document may contain.
 */
export const documentExtensions: Extensions = [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: {
      openOnClick: false,
      defaultProtocol: "https",
      isAllowedUri: (url) => SAFE_LINK.test(url),
      HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
    },
  }),
];
