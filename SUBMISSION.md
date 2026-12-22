# Submission

- **Live app:** <https://ajaia-docs-2sq6.onrender.com>
- **Source:** <https://github.com/vishal29bhp/ajaia-docs>
- **Walkthrough video:** see [`VIDEO_URL.txt`](VIDEO_URL.txt)
- **Accounts:** `maya@ajaia.test`, `jonas@ajaia.test`, `priya@ajaia.test`, `sam@ajaia.test`. The password for all four is `ajaia-demo`.

The first visit can take about a minute, because the free hosting plan sleeps when unused.

## What is included

| Item | Where |
| --- | --- |
| Source code | `server/`, `shared/`, `src/` |
| Unit, integration, penetration, performance and browser tests | `tests/`, run by `.github/workflows/ci.yml` |
| Check that blocks untested deploys | `scripts/require-passing-ci.mjs` |
| Setup and run instructions | `README.md` |
| Architecture note | `docs/ARCHITECTURE.md` |
| AI workflow note | `docs/AI_WORKFLOW.md` |
| Project brief given to the AI tool | `docs/RCTFC_PROMPT.md` |
| Deployment definition | `render.yaml` |
| Walkthrough video link | `VIDEO_URL.txt` |
| Screenshots | `docs/screenshots/` |

## What works

- Create, rename, edit, autosave, reopen and delete documents
- Bold, italic, underline, strikethrough, three heading levels, bulleted and numbered lists, quotes, undo and redo
- Import `.txt`, `.md` and `.docx` files up to 2 MB as new documents
- Share with a teammate as editor or viewer, change their role, or remove them
- Version history: see who changed what and when, view an earlier version and restore it
- Download any document you can read as Word or Markdown
- A library with recent documents, search, and separate "My documents" and "Shared with me" views
- An outline of the open document's headings
- Documents, formatting and shares survive refreshes and restarts
- Warnings instead of lost text when two people save at once or the connection drops

## What is incomplete

- No real-time co-editing. An open document picks up other people's saves within about ten seconds, and simultaneous edits produce a choice, not a merge.
- Imports leave out images and turn tables into plain paragraphs.
- Version history shows whole versions, without highlighting what changed.
- Accounts are seeded. There is no signup.

The reasons are in the [architecture note](docs/ARCHITECTURE.md).

## Next, with another 2 to 4 hours

A "currently editing" indicator, highlighted differences between versions, and comments.
