import type {
  ApiErrorBody,
  DocumentDetail,
  DocumentListItem,
  DocumentVersion,
  ExportFormat,
  ImportResult,
  RichTextNode,
  Share,
  ShareRole,
  User,
  VersionSummary,
} from "../shared/types";

/** A failed request. `message` is written for the person using the app. */
export class RequestError extends Error {
  constructor(
    /** HTTP status, or 0 when the server could not be reached. */
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const errorMessage = (err: unknown) =>
  err instanceof RequestError ? err.message : "Something went wrong. Please try again.";

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const isForm = body instanceof FormData;
  try {
    return await fetch(`/api${path}`, {
      method,
      headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
      body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new RequestError(0, "Can't reach the server. Check your connection.");
  }
}

async function readJson<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    const message = (data as ApiErrorBody | null)?.error?.message;
    throw new RequestError(response.status, message ?? "The server didn't respond as expected.");
  }
  return data as T;
}

const request = async <T>(method: string, path: string, body?: unknown): Promise<T> =>
  readJson<T>(await send(method, path, body));

export const api = {
  me: () => request<User>("GET", "/auth/me"),
  signIn: (email: string, password: string) =>
    request<User>("POST", "/auth/login", { email, password }),
  signOut: () => request<void>("POST", "/auth/logout"),
  users: () => request<User[]>("GET", "/users"),

  listDocuments: () => request<DocumentListItem[]>("GET", "/documents"),
  getDocument: (id: string) => request<DocumentDetail>("GET", `/documents/${id}`),
  createDocument: (input: { title?: string; content?: RichTextNode } = {}) =>
    request<DocumentDetail>("POST", "/documents", input),
  renameDocument: (id: string, title: string) =>
    request<DocumentDetail>("PATCH", `/documents/${id}`, { title }),
  saveContent: (id: string, content: RichTextNode, baseVersion: number) =>
    request<DocumentDetail>("PATCH", `/documents/${id}`, { content, baseVersion }),
  deleteDocument: (id: string) => request<void>("DELETE", `/documents/${id}`),
  exportDocument: async (id: string, format: ExportFormat): Promise<Blob> => {
    const response = await send("GET", `/documents/${id}/export?format=${format}`);
    return response.ok ? response.blob() : readJson<never>(response);
  },

  listVersions: (id: string) => request<VersionSummary[]>("GET", `/documents/${id}/versions`),
  getVersion: (id: string, version: number) =>
    request<DocumentVersion>("GET", `/documents/${id}/versions/${version}`),
  restoreVersion: (id: string, version: number) =>
    request<DocumentDetail>("POST", `/documents/${id}/versions/${version}/restore`),

  importFile: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<ImportResult>("POST", "/documents/import", form);
  },

  listShares: (id: string) => request<Share[]>("GET", `/documents/${id}/shares`),
  setShare: (id: string, userId: string, role: ShareRole) =>
    request<Share[]>("PUT", `/documents/${id}/shares/${userId}`, { role }),
  removeShare: (id: string, userId: string) =>
    request<Share[]>("DELETE", `/documents/${id}/shares/${userId}`),
};
