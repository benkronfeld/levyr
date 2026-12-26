import { describe, expect, it } from "vitest";

import { priorityFromJobTitle } from "./priority";

describe("priorityFromJobTitle", () => {
  it.each([
    "Founder",
    "Co-Founder and CTO",
    "Cofounder",
    "CEO",
    "Chief Executive Officer",
    "University Recruiter",
    "Head of Talent",
    "Hiring Manager",
  ])("ranks %s high", (title) => {
    expect(priorityFromJobTitle(title)).toBe("high");
  });

  it.each(["Director of Sales", "Head of Product", "Engineering Manager"])(
    "ranks %s medium",
    (title) => {
      expect(priorityFromJobTitle(title)).toBe("medium");
    },
  );

  it.each(["Software Engineer", "Founding Engineer", "Analyst"])(
    "ranks %s low",
    (title) => {
      expect(priorityFromJobTitle(title)).toBe("low");
    },
  );

  it("ranks nothing without a job title", () => {
    expect(priorityFromJobTitle(null)).toBeNull();
    expect(priorityFromJobTitle("  ")).toBeNull();
  });
});
