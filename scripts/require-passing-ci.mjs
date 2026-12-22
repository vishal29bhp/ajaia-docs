/**
 * Runs first in every Render build. Stops the deploy unless every test job has passed on
 * GitHub for exactly the commit being deployed. Waits while the tests are still running.
 *
 * The repository is public, so no token is needed. GitHub allows 60 anonymous requests an
 * hour per address; set GITHUB_TOKEN if that limit is ever reached.
 */
const REPOSITORY = "vishal29bhp/ajaia-docs";
const GATE = "Ready to deploy"; // The CI job that runs only when all the others passed.
const WAIT_MS = 30_000;
const ATTEMPTS = 24;

const commit = process.env.RENDER_GIT_COMMIT;
if (!commit) {
  console.error("RENDER_GIT_COMMIT is not set, so there is no commit to check.");
  process.exit(1);
}

const url = `https://api.github.com/repos/${REPOSITORY}/commits/${commit}/check-runs?check_name=${encodeURIComponent(GATE)}`;
const headers = { accept: "application/vnd.github+json" };
if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
  let state = "unknown";
  try {
    const response = await fetch(url, { headers });
    if (response.ok) {
      const [run] = (await response.json()).check_runs;
      state = run ? (run.conclusion ?? run.status) : "not started";
    } else {
      state = `unknown (GitHub answered ${response.status})`;
    }
  } catch (err) {
    state = `unknown (${err.message})`;
  }

  console.log(`Tests for ${commit.slice(0, 7)}: ${state}`);
  if (state === "success") process.exit(0);
  if (["failure", "cancelled", "skipped", "timed_out", "action_required"].includes(state)) break;
  if (attempt < ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, WAIT_MS));
}

console.error("Not deploying: the tests have not passed for this commit.");
process.exit(1);
