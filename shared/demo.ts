import type { User } from "./types.js";

/**
 * Seeded accounts for reviewers. The password is public on purpose: it is printed on the
 * sign-in page. A real deployment would replace this file with a proper identity provider.
 */
export const DEMO_PASSWORD = "ajaia-demo";

export const DEMO_USERS: User[] = [
  { id: "maya", name: "Maya Chen", email: "maya@ajaia.test" },
  { id: "jonas", name: "Jonas Weber", email: "jonas@ajaia.test" },
  { id: "priya", name: "Priya Nair", email: "priya@ajaia.test" },
  { id: "sam", name: "Sam Okafor", email: "sam@ajaia.test" },
];
