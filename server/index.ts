import { resolve } from "node:path";
import { createApp } from "./app.js";
import { openDb } from "./db.js";
import { fillMissingPreviews } from "./preview.js";
import { seed } from "./seed.js";

const port = Number(process.env.PORT ?? 3001);
const databaseUrl = process.env.DATABASE_URL;
const dataDir = resolve(process.env.DATA_DIR ?? ".data/postgres");

const db = await openDb({ databaseUrl, dataDir });
await seed(db);
await fillMissingPreviews(db);

const server = createApp(db, resolve("dist/client")).listen(port, () => {
  console.log(
    `API on http://localhost:${port} using ${databaseUrl ? "Postgres" : `PGlite in ${dataDir}`}`,
  );
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => void db.close().then(() => process.exit(0)));
    server.closeIdleConnections();
  });
}
