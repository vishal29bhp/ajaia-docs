# AI workflow note

## Tools

- **Claude Code (Claude Opus 5.6)** for the code, tests, documentation and browser checks.
- No AI runs inside the product, and reviewers need no API key.
- The voice in the walkthrough video is my own. Claude Code drafted the script, recorded the app by driving it in a browser, and edited the video. The recording shows the production build running on test data, with some waiting time cut out.

## How it was used

The assignment was first turned into a structured brief: role, context, task, format and constraints. It is in [`RCTFC_PROMPT.md`](RCTFC_PROMPT.md). The brief fixed the scope, the order of work and a definition of done before any code was written. Claude Code then worked from it: data model and access rules, API with tests, editor, browser checks, deployment, notes.

## Where it sped things up

- Boilerplate: project setup, API routes, dialogs, styles and CI.
- Test coverage. Permission checks involve many small combinations of person, role and action, which are tedious to write by hand.
- Exercising the app as two people at once, including a delayed save and a dropped connection.

## What was changed or rejected

**My own call: I rejected the first design.** It worked and its tests passed, but it was too basic. I supplied reference designs, and the interface was rebuilt to follow them: a white panel in a grey frame, a sidebar, lime accents, cards for recent documents and a table of all documents.

The other changes along the way:

| First version or obvious option | What happened |
| --- | --- |
| Real-time co-editing | Rejected while planning. Too much infrastructure for the timebox. Version-checked autosave protects people's text at a fraction of the cost |
| SQLite, the usual quick choice | Rejected. Free hosts wipe local files on restart, which would break the persistence requirement in the deployed app |
| Sending imported files to the browser as HTML | Rejected. Imports are converted to the editor's own format and validated on the server |
| Autosave that waited only once for a save in progress | Changed after review. Two callers could overlap, and the app could leave the page while believing everything was saved |
| Library list that read every document in full | Changed after the load test. Previews are now stored when a document is saved |
| Word import that trusted the size written in the file | Changed after the attack tests were planned. A small file could unpack to gigabytes. It is now unpacked against a hard limit |
| Default security headers | Tightened after the ZAP scan: stricter content rules, no unneeded browser permissions, and no caching of private answers |
| Sign-in that answered faster for unknown emails | Changed. The timing revealed who has an account |
| Markdown nested thousands of levels deep | Fixed after an attack test caused a server error. It now gets a clear message |
| Clicking in a shared document that ended with a list | Fixed. The editor library added an empty line, which was saved and credited to someone who had only come to read |
| A load test with no pauses between actions | Corrected. It measured a flood of requests, not people. Pauses were added, and the budgets stayed the same |
| Keeping every autosave in the version history | Rejected. It would add a version every second or so. One person's saves within five minutes count as one |
| Word export with plain headings | Fixed after opening the file. Each piece of text switched off its heading's bold. The import test had passed, because it compares structure and not looks |
| Imported code blocks | Fixed. Exporting and importing again showed that each gained an empty last line |
| Text the database can't store, such as a NUL character | Fixed. An attack test for the new features covers it, and it now gets a clear message |
| Leaving a document right after a save conflict | Changed after review. It dropped the unsaved text without asking. It now asks first |

## How it was checked

- **Before every deploy:** five suites (unit, integration, penetration, performance and browser automation) must pass, or the build stops.
- **Access and data rules:** API tests cover owner, editor, viewer and stranger, revoked access, and two simultaneous saves of which exactly one may win. They run against PGlite and a real Postgres server.
- **Version history and export:** tests cover restoring, a save and a restore at the same moment, and exported files that must import back as the same document.
- **Imports:** tests use real Markdown, Word and text input, plus embedded scripts, damaged files and files with the wrong extension.
- **User experience:** browser tests drive the production build with separate signed-in people. Every screen gets an automated accessibility check, and was reviewed at desktop and phone widths.
- **Types:** strict TypeScript across the API boundary, checked in CI on every push.

What tests can't show is whether the editor feels good to write in. That needs a person using it.
