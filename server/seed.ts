import { randomUUID } from "node:crypto";
import type { RichTextNode, ShareRole } from "../shared/types.js";
import { DEMO_PASSWORD, DEMO_USERS } from "../shared/demo.js";
import { hashPassword } from "./auth.js";
import { parseContent } from "./content.js";
import type { Db } from "./db.js";
import { buildPreview } from "./preview.js";

const text = (value: string, ...marks: string[]): RichTextNode => ({
  type: "text",
  text: value,
  ...(marks.length ? { marks: marks.map((type) => ({ type })) } : {}),
});
const paragraph = (...content: RichTextNode[]): RichTextNode => ({ type: "paragraph", content });
const heading = (level: number, value: string): RichTextNode => ({
  type: "heading",
  attrs: { level },
  content: [text(value)],
});
const list = (type: "bulletList" | "orderedList", items: RichTextNode[][]): RichTextNode => ({
  type,
  content: items.map((item) => ({ type: "listItem", content: [paragraph(...item)] })),
});

const SAMPLE_DOCUMENTS: {
  owner: string;
  title: string;
  shares: Record<string, ShareRole>;
  content: RichTextNode[];
}[] = [
  {
    owner: "maya",
    title: "Onboarding checklist refresh",
    shares: { jonas: "editor", priya: "viewer" },
    content: [
      heading(1, "Onboarding checklist refresh"),
      paragraph(
        text("The current checklist was written for a team of eight. "),
        text("Jonas can edit this page and Priya can only read it.", "bold"),
      ),
      heading(2, "What changes"),
      list("bulletList", [
        [text("Laptop and accounts are ready "), text("before", "underline"), text(" day one.")],
        [text("Each new hire has a named buddy for the first month.")],
        [text("The first shipped change happens in week one.")],
      ]),
      heading(2, "Next steps"),
      list("orderedList", [
        [text("Collect feedback from the last three hires.")],
        [text("Agree the week-one project list.")],
        [text("Retire the old spreadsheet.")],
      ]),
    ],
  },
  {
    owner: "jonas",
    title: "Support rota, January",
    shares: { maya: "viewer" },
    content: [
      heading(1, "Support rota, January"),
      paragraph(text("Swap directly with each other, then update this page.", "italic")),
      list("bulletList", [
        [text("Week 1: "), text("Jonas", "bold")],
        [text("Week 2: "), text("Priya", "bold")],
        [text("Week 3: "), text("Sam", "bold")],
        [text("Week 4: "), text("Maya", "bold")],
      ]),
    ],
  },
];

/** Creates the demo accounts, and sample documents the first time. Safe to run on every start. */
export async function seed(db: Db): Promise<void> {
  const { rows } = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM users");
  const firstRun = rows[0]?.count === 0;

  for (const user of DEMO_USERS) {
    await db.query(
      `INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO NOTHING`,
      [user.id, user.name, user.email, await hashPassword(DEMO_PASSWORD)],
    );
  }
  if (!firstRun) return;

  for (const sample of SAMPLE_DOCUMENTS) {
    const id = randomUUID();
    const content = parseContent({ type: "doc", content: sample.content });
    await db.query(
      `INSERT INTO documents (id, owner_id, title, content, preview, updated_by)
       VALUES ($1, $2, $3, $4, $5, $2)`,
      [
        id,
        sample.owner,
        sample.title,
        JSON.stringify(content),
        JSON.stringify(buildPreview(content)),
      ],
    );
    for (const [userId, role] of Object.entries(sample.shares)) {
      await db.query("INSERT INTO shares (document_id, user_id, role) VALUES ($1, $2, $3)", [
        id,
        userId,
        role,
      ]);
    }
  }
}
