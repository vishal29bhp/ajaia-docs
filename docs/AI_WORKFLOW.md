# AI workflow note

## Tools

- **Claude Code (Claude Opus 5.6)** for the code, tests, documentation and browser checks.
- No AI runs inside the product, and reviewers need no API key.

## How it was used

The assignment was first turned into a structured brief: role, context, task, format and constraints. It is in [`RCTFC_PROMPT.md`](RCTFC_PROMPT.md). The brief fixed the scope, the order of work and a definition of done before any code was written. Claude Code then worked from it: data model and access rules, API with tests, editor, browser checks, deployment, notes.

## Where it sped things up

- Boilerplate: project setup, API routes, dialogs, styles and CI.
- Test coverage. Permission checks involve many small combinations of person, role and action, which are tedious to write by hand.
- Exercising the app as two people at once, including a delayed save and a dropped connection.

## What was changed or rejected

| First version or obvious option | What happened |
| --- | --- |
| Real-time co-editing | Rejected while planning. Too much infrastructure for the timebox. Version-checked autosave protects people's text at a fraction of the cost |
| SQLite, the usual quick choice | Rejected. Free hosts wipe local files on restart, which would break the persistence requirement in the deployed app |
| Sending imported files to the browser as HTML | Rejected. Imports are converted to the editor's own format and validated on the server |
| Autosave that waited only once for a save in progress | Changed after review. Two callers could overlap, and the app could leave the page while believing everything was saved |
| Leaving a document right after a save conflict | Changed after review. It dropped the unsaved text without asking. It now asks first |

## How it was checked

- **Access and data rules:** API tests cover owner, editor, viewer and stranger, revoked access, and two simultaneous saves of which exactly one may win. They run against PGlite and a real Postgres server.
- **Imports:** tests use real Markdown, Word and text input, plus embedded scripts, damaged files and files with the wrong extension.
- **User experience:** browser tests drive the production build with separate signed-in people. Screens were also reviewed at desktop and phone widths.
- **Types:** strict TypeScript across the API boundary, checked in CI on every push.

What tests can't show is whether the editor feels good to write in. That needs a person using it.
