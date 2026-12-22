# Architecture note

## What I optimized for

A shared editor has to get two things right before anything else matters: **the right people can open a document, and nobody loses what they typed.** Most of the effort went there. Everything else was kept as small as it could be while still feeling finished.

## Shape

```
Browser (React + TipTap)  ──JSON──▶  Express API  ──SQL──▶  Postgres
                                     serves the built frontend too
```

One TypeScript package and one deployable service. The frontend and API share an origin, so there is no CORS setup and the session cookie stays simple.

| Table | Holds |
| --- | --- |
| `users` | Seeded accounts with scrypt password hashes |
| `sessions` | Hashes of session tokens, with an expiry |
| `documents` | Owner, title, content as JSON, and a version number |
| `document_versions` | Earlier contents of a document, who wrote them and when |
| `shares` | One row per document and person, with the role `viewer` or `editor` |

## Decisions

**Content is stored as structured JSON, not HTML.** [`shared/editorSchema.ts`](../shared/editorSchema.ts) defines what a document may contain. The editor renders from it, the importer converts into it, and the server validates every save against it. Unknown nodes and unsafe links are refused, so there is no stored HTML to sanitize and no way for the two sides to disagree.

**Access is decided in the query.** Every read joins `shares` for the signed-in user, so a document they can't see produces no row. They get the same "not found" as for an id that doesn't exist, which avoids revealing that it does. Viewers get a 403 on writes, and only owners can share or delete. The UI hides what someone can't do, but the server is what enforces it.

**Autosave with version checks instead of real-time co-editing.** Each save names the version it was based on, and the database applies it only if that is still current. When two people save at once, the second is told who saved first and can keep their text as a separate copy or load the newer version. Open documents also check for new versions about every ten seconds while nothing is unsaved, so taking turns works without reloading. Merging simultaneous edits properly needs CRDTs, a socket server and presence. That would have used the whole timebox and left the basics thin.

**Postgres everywhere, with nothing to install.** Production uses a Postgres server. Local development and tests use PGlite, which is Postgres compiled to WebAssembly, so they run the same SQL. SQLite would have been simpler, but free hosts wipe the disk on restart, and supporting two SQL dialects invites bugs that only appear in production.

**Seeded accounts with real sessions.** Reviewers need to switch between people quickly, so there is no signup. Underneath, sign-in is real: hashed passwords, HTTP-only cookies, server-side sessions and a limit on failed attempts. A company deployment would swap this for single sign-on without touching the sharing code.

**Untested code can't be deployed.** The Render build first asks GitHub whether every test suite passed for that exact commit, and stops if not. The check lives in the repository, needs no secret, and also covers deploys started by hand.

**Previews are stored, not computed.** The library shows a miniature of each document. The first version read every document's content to draw it, and the load test showed the list slowing down. The preview is now saved next to the content.

**History keeps versions worth going back to.** Autosave runs about once a second while someone types, so keeping every save would bury the useful ones. Saves by one person within five minutes count as one version. A new one starts when someone else edits, when the five minutes are over, or when a version is restored. What an imported document started with is always kept. Checking the version, keeping the old content and writing the new one happen in a single SQL statement, so two saves at once can't lose a version between them. Restoring adds a new version and removes nothing, so it can be undone. Viewers can't open the history, because it can hold text that was removed on purpose.

**Exports are checked by importing them.** Markdown and Word files are written on the server from the same document format. The tests export a document that uses every kind of formatting, import the file again and expect the same document back.

**Imports create a new document.** Merging a file into an existing draft raises questions about where it goes and how to undo it. A new document is predictable and can't damage existing work. Anything that couldn't be kept is reported, not dropped silently.

## What I left out, and why

| Left out | Reason |
| --- | --- |
| Real-time cursors and merging | High cost. Version checks already prevent lost work |
| Comments | Useful, but not needed to create, import or share |
| PDF export | Word and browsers already make PDFs, and doing it on the server needs a browser there |
| Folders and full-text search | The library filters by title and owner, which is enough at demo scale |
| Images and tables | Each needs storage, editing UI and import rules of its own |
| Signup and email invitations | Would slow reviewers down and need an email service |

Three stretch items went in after the core worked. **Viewer and editor roles**, because sharing without a read-only option isn't realistic for a team. **Version history**, because letting others edit your document is easier when you can go back. **Export**, so that documents can leave as easily as they arrive.

## Known limits

- Titles aren't version-checked. If two people rename at once, the last one wins.
- The document list isn't paginated.
- History covers the text, not the title or who had access. The newest 50 earlier versions are kept, and it shows whole versions, not the differences between them.
- Tables and added columns are created at startup. A change to existing data would call for a migration tool.
- Converting a long formatted file occupies the server: about three seconds for 300 KB of Markdown. Writing the same file for Word takes up to two seconds. The size is capped, and a background worker would be the next step.
- The attack tests and the ZAP scan are automated. They don't replace a review by a security specialist.

## With another 2 to 4 hours

1. Presence ("Jonas is editing"), which would prevent most conflicts before they happen.
2. Highlighted differences between two versions.
3. Comments on a selected passage.
