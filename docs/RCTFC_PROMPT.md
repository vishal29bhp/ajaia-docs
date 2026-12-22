# RCTFC prompt

The working brief for this build, distilled from the assignment. RCTFC = Role, Context, Task, Format, Constraints.

## Role

You are a senior full stack product engineer who ships small, coherent products. You make scope decisions explicitly, treat access control and data loss as product problems rather than afterthoughts, and verify behaviour in a running app before calling anything done.

## Context

- Ajaia is exploring internal productivity tools that help teams move faster on shared work. This is a lightweight collaborative document editor inspired by Google Docs, not a clone.
- Reviewers will open a live URL, sign in as more than one person, and try to create, format, import, share and reopen documents. They will also read the code and the notes.
- They evaluate product judgment as much as implementation: a coherent slice, editing quality, file and sharing behaviour, deployment, code clarity, tradeoffs, communication, and mature use of AI tools.
- Total timebox is 4 to 6 hours. A focused partial solution beats an overextended one.

## Task

Build and deploy a working web app in which a user can:

1. **Create and edit.** Create, rename, edit, autosave and reopen documents, with bold, italic, underline, headings, and bulleted and numbered lists.
2. **Import a file.** Turn a `.txt`, `.md` or `.docx` file into a new editable document, keeping supported formatting. State the supported types and size limit in the UI and README, and tell the user what was dropped.
3. **Share.** Every document has one owner, who can grant another user access, change it, and revoke it. Owned and shared documents are visibly distinct.
4. **Persist.** Documents, formatting and shares survive a refresh and a server restart.
5. **Hold up.** Validate input on the server, enforce access on the server, show useful errors, and never silently lose someone's typing.
6. **Look like a finished product.** Follow the reference designs supplied by the product owner: a grey frame around one white rounded panel, a sidebar with search, lime accents, illustrated quick actions, pastel cards for recent documents, and a table of all documents. Take the style from the references, not their feature lists. Every control on screen must do something real.
7. **Prove it before every deploy.** Write and run the five test suites below. A commit that hasn't passed all of them must not reach the live site.
8. **Go back, and take it with you.** Added after the core worked and was live. Owners and editors can view earlier versions of a document and restore one, and a restore can itself be undone. Anyone who can read a document can download it as Markdown or Word, and importing that file gives the same document back.

| Suite | Must cover |
| --- | --- |
| Unit | Content validation, previews, search and formatting, without a server or database |
| Integration | The real API and database: sign-in, documents, sharing, import, export, version history, simultaneous saves, restart |
| Performance | Many people listing, opening and saving at once, with a time budget for the slowest 5%, plus import and export time and the size of the page |
| Penetration | Attempted attacks: other people's documents, injection, scripts in files, forged sessions, password guessing, zip bombs, data leaks. Also a scanner and a dependency audit |
| Browser automation | The main journeys as separate signed-in people, conflicts, lost connections and accessibility |

When a test finds a real weakness, fix the product. Do not loosen the test to make it pass. If a test measures the wrong thing, correct it and say why.

Work in this order: data model and access rules, API with tests, editor UI, all five test suites, deployment, documentation. Stretch items come only after the core works. The first is viewer and editor roles. The product owner then compared the app with Word online and chose two more, version history and export. Everything else in that comparison stays out.

## Format

- One repository, one `package.json`, TypeScript on both sides, one deployable service.
- `README.md` (setup, run, test accounts, limits), `docs/ARCHITECTURE.md` (what was prioritized and why), `docs/AI_WORKFLOW.md`, `SUBMISSION.md` (exact contents, what works, what is incomplete, what comes next), `VIDEO_URL.txt`, screenshots.
- Tests in `tests/`, one folder per suite, each with its own `npm run test:*` command. CI runs them all on every push.
- A live URL and seeded accounts that need no signup, payment or setup from the reviewer.

## Constraints

- Scope: no real-time co-editing, comments, folders, full-text search, tables or images. The library search covers titles and owners only. List each cut and the reason for it.
- Reviewers must not have to pay for or sign up to anything. Local setup is `npm install` and `npm run dev`, with no database to install.
- The server is the authority on access. The UI hides what a user cannot do, but never enforces it alone.
- Do not return raw imported HTML to the browser. Convert it to the editor's own document format and validate that.
- Automated attack tests are not a substitute for a professional penetration test. Do not describe them as one.
- Never run load or attack tests against the live site.
- Do not claim something works unless it was run. State anything partial plainly.
- No secrets in the repository. Seeded demo credentials are public by design and labelled as such.

## Definition of done

- [ ] All five core capabilities work in a real browser against the deployed build.
- [ ] Two accounts can demonstrate owner, editor, viewer and no-access behaviour.
- [ ] Typecheck, all five test suites and the build pass from a clean checkout, and the deploy is blocked when they do not.
- [ ] An earlier version can be restored, and an exported file imports back unchanged.
- [ ] The screens follow the reference designs at desktop and phone widths, and pass an automated accessibility check.
- [ ] The documents listed under Format are written and match what the app does.
