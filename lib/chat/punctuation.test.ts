import { describe, expect, it } from "vitest";

import { cleanTurns } from "./history";
import { stripEmDashes } from "./punctuation";

describe("stripEmDashes", () => {
  it.each([
    ["Priya — the founder — is there.", "Priya, the founder, is there."],
    ["Two replies—both unread.", "Two replies, both unread."],
    ["Done. — Nothing else.", "Done. Nothing else."],
    ["Wait —.", "Wait."],
    ["One thing —\nanother", "One thing\nanother"],
    ["— Maya\n  — Priya", "- Maya\n  - Priya"],
    ["Thanks,\n—Alex", "Thanks,\nAlex"],
    ["Location: —\nGoal: intro", "Location: none\nGoal: intro"],
    ["Between 10—20 people", "Between 10–20 people"],
  ])("rewrites %j", (input, expected) => {
    expect(stripEmDashes(input)).toBe(expected);
  });

  it("leaves hyphens and en dashes alone", () => {
    const text = "- A follow-up, 9–5, Mon – Fri, --flag";
    expect(stripEmDashes(text)).toBe(text);
  });
});

describe("cleanTurns", () => {
  it("cleans saved answers and keeps the owner's own words", () => {
    expect(
      cleanTurns([
        { role: "user", content: "Who — and why?" },
        { role: "assistant", content: "Maya — a founder.", actions: ["A — B"] },
      ]),
    ).toEqual([
      { role: "user", content: "Who — and why?" },
      { role: "assistant", content: "Maya, a founder.", actions: ["A, B"] },
    ]);
  });
});
