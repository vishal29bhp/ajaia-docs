/**
 * Load test. Starts the production build with a library of documents, then has many people
 * list, open and save at the same time. Fails when a request errors or when the slowest
 * 5% of any action goes over its budget.
 *
 * Needs `npm run build` first. Uses TEST_DATABASE_URL when set, otherwise a temporary PGlite.
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { DEMO_PASSWORD, DEMO_USERS } from "../../shared/demo";
import type { DocumentDetail, ImportResult, RichTextNode } from "../../shared/types";

const PORT = 3400;
const BASE = `http://localhost:${PORT}/api`;
const DOCUMENTS_PER_PERSON = 50;
const PARALLEL_USERS = 20;
const DURATION_MS = 12_000;
/** Pause between actions. Still far busier than a person: autosave waits 800 ms after typing. */
const PAUSE_MS = 250;

/** 95th percentile budgets in milliseconds. */
const BUDGETS_MS: Record<string, number> = { list: 250, open: 200, save: 300 };
const IMPORT_BUDGET_MS = 5_000;
const EXPORT_BUDGET_MS = 3_000;
const SCRIPT_BUDGET_KB = 250;

const timings: Record<string, number[]> = { list: [], open: [], save: [] };
const failures: string[] = [];

async function call<T>(cookie: string, method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(BASE + path, {
    method,
    headers: { cookie, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${method} ${path} answered ${response.status}`);
  return (await response.json()) as T;
}

async function timed<T>(action: string, work: () => Promise<T>): Promise<T> {
  const started = performance.now();
  const result = await work();
  timings[action]?.push(performance.now() - started);
  return result;
}

async function signIn(email: string): Promise<string> {
  const response = await fetch(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: DEMO_PASSWORD }),
  });
  return response.headers.getSetCookie()[0]!.split(";")[0]!;
}

/** About two pages of text. */
const pages = (label: string): RichTextNode => ({
  type: "doc",
  content: Array.from({ length: 20 }, (_, i) => ({
    type: "paragraph",
    content: [{ type: "text", text: `${label} ${i}. ${"The quick brown fox jumps. ".repeat(12)}` }],
  })),
});

/** One person working in a document of their own until time is up. */
async function person(cookie: string, until: number): Promise<void> {
  let document = await call<DocumentDetail>(cookie, "POST", "/documents", {
    content: pages("Start"),
  });
  const pause = () =>
    new Promise((resolve) => setTimeout(resolve, PAUSE_MS * (0.5 + Math.random())));
  while (performance.now() < until) {
    await pause();
    await timed("list", () => call(cookie, "GET", "/documents"));
    await pause();
    await timed("open", () => call(cookie, "GET", `/documents/${document.id}`));
    await pause();
    document = await timed("save", () =>
      call<DocumentDetail>(cookie, "PATCH", `/documents/${document.id}`, {
        content: pages("Edit"),
        baseVersion: document.version,
      }),
    );
  }
}

const dataDir = mkdtempSync(join(tmpdir(), "ajaia-load-"));
const server = spawn(process.execPath, ["dist/server/server/index.js"], {
  env: {
    ...process.env,
    PORT: String(PORT),
    DATA_DIR: join(dataDir, "db"),
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? "",
  },
  stdio: ["ignore", "ignore", "inherit"],
});

try {
  for (let attempt = 0; ; attempt++) {
    const ready = await fetch(`${BASE}/health`).then(
      (r) => r.ok,
      () => false,
    );
    if (ready) break;
    if (attempt === 60) throw new Error("The server did not start");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  const cookies = await Promise.all(DEMO_USERS.map((user) => signIn(user.email)));
  for (const cookie of cookies) {
    for (let i = 0; i < DOCUMENTS_PER_PERSON; i++) {
      await call(cookie, "POST", "/documents", { title: `Document ${i}`, content: pages("Seed") });
    }
  }

  const until = performance.now() + DURATION_MS;
  await Promise.all(
    Array.from({ length: PARALLEL_USERS }, (_, i) => person(cookies[i % cookies.length]!, until)),
  );

  console.log(
    `${PARALLEL_USERS} people at once for ${DURATION_MS / 1000} seconds, each acting every ${PAUSE_MS} ms or so\n`,
  );
  console.log("action   requests   median     p95   budget");
  for (const [action, values] of Object.entries(timings)) {
    values.sort((a, b) => a - b);
    const at = (share: number) => values[Math.floor(values.length * share)] ?? Infinity;
    const budget = BUDGETS_MS[action]!;
    const cells = [at(0.5), at(0.95), budget].map((ms) => `${ms.toFixed(0)} ms`.padStart(8));
    console.log(`${action.padEnd(8)} ${String(values.length).padStart(8)} ${cells.join("")}`);
    if (at(0.95) > budget) failures.push(`${action} is over its budget`);
  }

  const form = new FormData();
  const markdown =
    "## Section\n\nSome **bold** text and a [link](https://example.com).\n\n- one\n- two\n\n";
  form.append(
    "file",
    new Blob([markdown.repeat(Math.floor(300_000 / markdown.length))]),
    "large.md",
  );
  const importStarted = performance.now();
  const imported = await fetch(`${BASE}/documents/import`, {
    method: "POST",
    headers: { cookie: cookies[0]! },
    body: form,
  });
  const importMs = performance.now() - importStarted;
  console.log(
    `\nImport a 300 KB Markdown file: ${importMs.toFixed(0)} ms (budget ${IMPORT_BUDGET_MS} ms)`,
  );
  if (!imported.ok) failures.push(`the import answered ${imported.status}`);
  if (importMs > IMPORT_BUDGET_MS) failures.push("the import is over its budget");

  const { document: large } = (await imported.json()) as ImportResult;
  for (const format of ["md", "docx"]) {
    const started = performance.now();
    const response = await fetch(`${BASE}/documents/${large.id}/export?format=${format}`, {
      headers: { cookie: cookies[0]! },
    });
    await response.arrayBuffer();
    const ms = performance.now() - started;
    console.log(`Download it as .${format}: ${ms.toFixed(0)} ms (budget ${EXPORT_BUDGET_MS} ms)`);
    if (!response.ok) failures.push(`the .${format} download answered ${response.status}`);
    if (ms > EXPORT_BUDGET_MS) failures.push(`the .${format} download is over its budget`);
  }

  const scriptKb = readdirSync("dist/client/assets")
    .filter((name) => name.endsWith(".js"))
    .reduce(
      (sum, name) => sum + gzipSync(readFileSync(join("dist/client/assets", name))).length / 1024,
      0,
    );
  console.log(
    `JavaScript sent to the browser: ${scriptKb.toFixed(0)} KB gzipped (budget ${SCRIPT_BUDGET_KB} KB)`,
  );
  if (scriptKb > SCRIPT_BUDGET_KB) failures.push("the JavaScript bundle is over its budget");
} catch (err) {
  failures.push(err instanceof Error ? err.message : String(err));
} finally {
  const stopped = new Promise((resolve) => server.once("exit", resolve));
  server.kill();
  await stopped;
  rmSync(dataDir, { recursive: true });
}

if (failures.length) {
  console.error(`\nFailed: ${failures.join("; ")}`);
  process.exit(1);
}
console.log("\nEverything is within budget.");
