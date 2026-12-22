import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DocumentDetail, RichTextNode } from "../shared/types";
import { api, errorMessage, RequestError } from "./api";

const SAVE_DELAY_MS = 800;
const RETRY_DELAY_MS = 5_000;
const REFRESH_INTERVAL_MS = 10_000;

export type SaveState =
  | { status: "saved" }
  | { status: "unsaved" }
  | { status: "saving" }
  /** A save failed in a way that may pass, such as a lost connection. It is being retried. */
  | { status: "retrying"; message: string }
  /** Saving can't continue: someone else saved first, or access was removed. */
  | { status: "blocked"; reason: "conflict" | "access"; message: string };

/**
 * Saves the editor's content shortly after typing stops, and picks up other people's saves
 * while there is nothing unsaved here. Every save names the version it was based on, so the
 * server refuses it if someone else got there first, and neither side's text is overwritten.
 */
export function useAutosave(
  editor: Editor | null,
  initial: DocumentDetail,
  onRemoteChange: (document: DocumentDetail) => void,
) {
  const [state, setState] = useState<SaveState>({ status: "saved" });
  const version = useRef(initial.version);
  const dirty = useRef(false);
  const blocked = useRef(false);
  const inFlight = useRef<Promise<void> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const id = initial.id;

  /** Saves until nothing is unsaved. Resolves to false when something could not be saved. */
  const flush = useCallback(async (): Promise<boolean> => {
    clearTimeout(timer.current);
    while (inFlight.current) await inFlight.current;
    if (!editor || !dirty.current) return true;
    if (blocked.current) return false;

    const save = async () => {
      dirty.current = false;
      setState({ status: "saving" });
      try {
        const saved = await api.saveContent(id, editor.getJSON() as RichTextNode, version.current);
        version.current = saved.version;
        setState({ status: dirty.current ? "unsaved" : "saved" });
      } catch (err) {
        dirty.current = true;
        const status = err instanceof RequestError ? err.status : 0;
        const message = errorMessage(err);
        if (status === 409 || status === 403 || status === 404) {
          blocked.current = true;
          setState({ status: "blocked", reason: status === 409 ? "conflict" : "access", message });
        } else {
          setState({ status: "retrying", message });
          clearTimeout(timer.current);
          timer.current = setTimeout(() => void flush(), RETRY_DELAY_MS);
        }
      } finally {
        inFlight.current = null;
      }
    };
    inFlight.current = save();
    await inFlight.current;
    return !dirty.current;
  }, [editor, id]);

  /** Replaces the editor's content with the stored version, dropping local changes. */
  const applyRemote = useCallback(
    (latest: DocumentDetail) => {
      if (!editor) return;
      version.current = latest.version;
      dirty.current = false;
      blocked.current = false;
      const { from, to } = editor.state.selection;
      editor.commands.setContent(latest.content, { emitUpdate: false });
      const end = editor.state.doc.content.size;
      editor.commands.setTextSelection({ from: Math.min(from, end), to: Math.min(to, end) });
      setState({ status: "saved" });
    },
    [editor],
  );

  /** Shows a stored state of the document in place of what the editor holds. */
  const adopt = useCallback(
    (stored: DocumentDetail) => {
      applyRemote(stored);
      onRemoteChange(stored);
    },
    [applyRemote, onRemoteChange],
  );

  const loadLatest = useCallback(async () => adopt(await api.getDocument(id)), [adopt, id]);

  useEffect(() => {
    if (!editor) return;
    const onUpdate = () => {
      dirty.current = true;
      if (blocked.current) return;
      if (!inFlight.current) setState({ status: "unsaved" });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
    };
    editor.on("update", onUpdate);
    return () => {
      editor.off("update", onUpdate);
      void flush();
    };
  }, [editor, flush]);

  useEffect(() => {
    const refresh = async () => {
      const idle = () => !dirty.current && !blocked.current && !inFlight.current;
      if (document.hidden || !idle()) return;
      try {
        const latest = await api.getDocument(id);
        // Typing may have started while the request was on its way.
        if (!idle()) return;
        if (latest.version > version.current) applyRemote(latest);
        onRemoteChange(latest);
      } catch (err) {
        if (err instanceof RequestError && err.status === 404) {
          blocked.current = true;
          setState({ status: "blocked", reason: "access", message: err.message });
        }
        // Anything else is a passing failure. The next refresh or save will report it.
      }
    };
    const onVisibility = () => void (document.hidden ? flush() : refresh());
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (dirty.current || inFlight.current) event.preventDefault();
    };
    const interval = setInterval(() => void refresh(), REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [applyRemote, flush, id, onRemoteChange]);

  return { state, flush, loadLatest, adopt };
}
