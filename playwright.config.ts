import { defineConfig } from "@playwright/test";

const port = 3100;

/** Runs against the production build and a database that is recreated on every run. */
export default defineConfig({
  testDir: "tests/e2e",
  workers: 1,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${port}`,
    channel: process.env.E2E_CHANNEL,
    trace: "retain-on-failure",
  },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "rm -rf .data/e2e && npm run build && npm start",
        url: `http://localhost:${port}/api/health`,
        env: { PORT: String(port), DATA_DIR: ".data/e2e", DATABASE_URL: "" },
        timeout: 60_000,
      },
});
