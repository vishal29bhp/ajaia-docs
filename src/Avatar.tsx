import type { User } from "../shared/types";

const HUES = [162, 28, 262, 210, 340, 90, 190];

/** Initials on a colour that stays the same for a given person. Decorative: always sits beside the name. */
export function Avatar({ user }: { user: User }) {
  const initials = user.name
    .split(" ")
    .map((part) => part[0])
    .slice(0, 2)
    .join("");
  const hue =
    HUES[[...user.id].reduce((sum, char) => sum * 31 + char.charCodeAt(0), 0) % HUES.length];
  return (
    <span className="avatar" aria-hidden="true" style={{ background: `hsl(${hue} 45% 32%)` }}>
      {initials}
    </span>
  );
}
