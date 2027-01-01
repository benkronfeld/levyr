import { describe, expect, it } from "vitest";

import { typedTagNames } from "./typed-tags";

const STORED = ["Research, Development", "SaaS"];

describe("typedTagNames", () => {
  it("keeps a stored tag with a comma whole", () => {
    expect(typedTagNames("Research, Development, SaaS", STORED)).toEqual([
      "Research, Development",
      " SaaS",
    ]);
  });

  it("splits what was newly typed", () => {
    expect(typedTagNames("Fintech,AI", STORED)).toEqual(["Fintech", "AI"]);
  });
});
