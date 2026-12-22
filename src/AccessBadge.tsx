import type { Access } from "../shared/types";

const LABELS: Record<Access, string> = {
  owner: "Owner",
  editor: "Can edit",
  viewer: "View only",
};

export function AccessBadge({ access }: { access: Access }) {
  return <span className={`badge ${access}`}>{LABELS[access]}</span>;
}
