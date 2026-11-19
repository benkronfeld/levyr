import { describe, expect, it } from "vitest";

import { blankOverride, overrideKey } from "./overrides";

describe("overrideKey", () => {
  it("combines the step position and lead id", () => {
    expect(overrideKey(2, "lead-1")).toBe("2:lead-1");
  });

  it("distinguishes the same lead at different steps", () => {
    expect(overrideKey(0, "lead-1")).not.toBe(overrideKey(1, "lead-1"));
  });
});

describe("blankOverride", () => {
  it("trims a value", () => {
    expect(blankOverride("  hello ")).toBe("hello");
  });

  it("treats blank and nullish values as absent", () => {
    expect(blankOverride("   ")).toBeNull();
    expect(blankOverride("")).toBeNull();
    expect(blankOverride(null)).toBeNull();
    expect(blankOverride(undefined)).toBeNull();
  });
});
