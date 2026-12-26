import { describe, expect, it } from "vitest";

import { normalizeCompanyName } from "./match";

describe("normalizeCompanyName", () => {
  it.each([
    ["Acme, Inc.", "acme"],
    ["  ACME   LLC ", "acme"],
    ["Acme L.L.C.", "acme"],
    ["Acme Co., Ltd.", "acme"],
    ["Acme Corporation", "acme"],
    ["Smith & Co.", "smith"],
    ["Johnson & Johnson", "johnson and johnson"],
    ["O'Neil-Data", "oneil data"],
  ])("normalizes %s", (input, expected) => {
    expect(normalizeCompanyName(input)).toBe(expected);
  });

  it("strips suffixes only at the end", () => {
    expect(normalizeCompanyName("Co Op Labs")).toBe("co op labs");
  });

  it("never strips a name down to nothing", () => {
    expect(normalizeCompanyName("Company")).toBe("company");
    expect(normalizeCompanyName("...")).toBe("");
  });
});
