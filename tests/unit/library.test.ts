import { describe, expect, it } from "vitest";
import type { Access, DocumentListItem } from "../../shared/types";
import { documentsInView, searchDocuments } from "../../src/documentList";
import { formatWhen } from "../../src/format";

const item = (title: string, owner: string, access: Access): DocumentListItem => ({
  id: title,
  title,
  access,
  owner: { id: owner, name: owner, email: "" },
  sharedWith: 0,
  updatedAt: "",
  updatedBy: owner,
  preview: [],
});

const documents = [
  item("Launch plan", "Maya Chen", "owner"),
  item("Support rota", "Jonas Weber", "viewer"),
  item("Launch budget", "Jonas Weber", "editor"),
];
const titles = (found: DocumentListItem[]) => found.map((d) => d.title);

describe("searchDocuments", () => {
  it.each([
    ["", ["Launch plan", "Support rota", "Launch budget"]],
    ["  LAUNCH ", ["Launch plan", "Launch budget"]],
    ["weber launch", ["Launch budget"]],
    ["nothing", []],
  ])("finds the right documents for %j", (query, expected) => {
    expect(titles(searchDocuments(documents, query))).toEqual(expected);
  });
});

it("documentsInView separates my documents from shared ones", () => {
  expect(documentsInView(documents, "all")).toEqual(documents);
  expect(titles(documentsInView(documents, "owned"))).toEqual(["Launch plan"]);
  expect(titles(documentsInView(documents, "shared"))).toEqual(["Support rota", "Launch budget"]);
});

describe("formatWhen", () => {
  const now = Date.parse("2026-06-15T12:00:00Z");
  it.each([
    ["2026-06-15T11:59:50Z", "Just now"],
    ["2026-06-15T11:55:00Z", "5 minutes ago"],
    ["2026-06-15T09:00:00Z", "3 hours ago"],
    ["2026-06-14T12:00:00Z", "yesterday"],
    ["2026-05-01T12:00:00Z", "May 1, 2026"],
  ])("shows %s as %s", (iso, expected) => {
    expect(formatWhen(iso, now)).toBe(expected);
  });
});
