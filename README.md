# Ajaia Docs

A lightweight collaborative document editor: write rich text in the browser, import files, share documents with teammates as editors or viewers, go back to earlier versions, and download as Word or Markdown.

**Live app:** <https://ajaia-docs-2sq6.onrender.com>

The live app runs on a free plan that sleeps after 15 minutes without traffic, so the first visit can take about a minute.

| Demo account | Email | In the sample data |
| --- | --- | --- |
| Maya Chen | `maya@ajaia.test` | Owns a document shared with Jonas and Priya, can view one of Jonas's |
| Jonas Weber | `jonas@ajaia.test` | Can edit Maya's document |
| Priya Nair | `priya@ajaia.test` | Can only view Maya's document |
| Sam Okafor | `sam@ajaia.test` | Has no access to anything yet |

Every account uses the password `ajaia-demo`. The sign-in page also has one-click buttons.

![The editor](docs/screenshots/3-editor.png)

## Try it in two minutes

1. Sign in as **Maya**. The table shows who owns each document and what you may do with it. **My documents** and **Shared with me** separate the two.
2. Create a document, rename it in the title bar, and format some text. It saves by itself. Reload to check.
3. Back in the overview, drop a `.txt`, `.md` or `.docx` file onto the page, or choose **Import or drop a file**.
4. Open **Share** and add **Sam** as a viewer.
5. In a private window, sign in as **Sam**. The document is under **Shared with me** and is read-only.
6. Change Sam to "Can edit". After about ten seconds Sam's window becomes editable, without a reload.
7. Type something as Sam. In Maya's window open **History**, pick the earlier version and restore it.
8. Choose **Download** to save the document as Word or Markdown.

## Run it locally

You need Node.js 22 or newer. There is no database to install.

```bash
npm install
npm run dev
```

Open <http://localhost:5173>. The API runs on port 3001 and data is kept in `.data/postgres`. Delete the `.data` folder to start again with fresh sample data.

To run the production build instead, use `npm run build && npm start` and open <http://localhost:3001>.

| Variable | Purpose | Default |
| --- | --- | --- |
| `DATABASE_URL` | Use this Postgres server instead of the built-in database | none |
| `DATA_DIR` | Folder for the built-in database | `.data/postgres` |
| `PORT` | Port for the server | `3001` |

## Test it

```bash
npm run build                         # the last three suites test the production build
npx playwright install chromium       # once, for the browser suite
npm test                              # all five suites
```

| Suite | Command | What it does |
| --- | --- | --- |
| Unit | `npm run test:unit` | Content validation, previews, search, dates |
| Integration | `npm run test:integration` | The real API on a real database, including version history, export, simultaneous saves and restarts |
| Penetration | `npm run test:security` | Attempts attacks on the API and passes when they fail |
| Performance | `npm run test:performance` | 20 busy people at once, checked against time budgets |
| Browser automation | `npm run test:e2e` | Full journeys in Chrome as different people, plus accessibility |

`E2E_CHANNEL=chrome npm run test:e2e` uses an installed Chrome instead of downloading one.

CI runs every suite on each push. It also repeats the API tests on a Postgres server, audits dependencies and scans the running app with OWASP ZAP. **A commit can't be deployed until all of it passes:** the Render build starts with [`scripts/require-passing-ci.mjs`](scripts/require-passing-ci.mjs), which checks the result on GitHub and stops the build otherwise.

The **Live check** workflow runs the browser tests against a deployed address and deletes the documents it creates.

## File import

- Supported: `.txt`, `.md` and `.docx`, up to 2 MB. Each file becomes a new document that you own.
- Kept: headings, bold, italic, underline, strikethrough, lists, quotes, code and web links. Headings below level 3 become plain paragraphs.
- Not kept: images are left out and tables become plain paragraphs. The app says so after the import.
- Text files must be UTF-8. Very long formatted files (roughly 300 pages) are refused.

## Version history and download

- Owners and editors can view and restore earlier versions. Viewers can't.
- Saves by one person within five minutes count as one version. The newest 50 earlier versions are kept.
- Restoring adds a new version, so nothing is lost and it can be undone.
- Everyone who can open a document can download it as `.docx` or `.md`. Markdown has no underline, so it is written as `<u>`. Word files show code in a typewriter font, which isn't recognized as code when imported again.

## Deploy it

[`render.yaml`](render.yaml) describes one free web service and one free Postgres database on [Render](https://render.com). In the Render dashboard choose **New > Blueprint** and select this repository. Tables, demo accounts and sample documents are created on first start.

Render deletes free Postgres databases after 30 days plus a grace period, so a long-lived deployment needs a paid database or another `DATABASE_URL`.

## Where things are

```
server/   Express API: sign-in, documents, sharing, versions, import, export, database
shared/   Types and the document format, used by both sides
src/      React app
tests/    One folder for each test suite
scripts/  The check that blocks untested deploys
docs/     Architecture note, AI workflow note, project brief, screenshots
```

Read next: [architecture note](docs/ARCHITECTURE.md), [AI workflow note](docs/AI_WORKFLOW.md), [submission contents](SUBMISSION.md).
