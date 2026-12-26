import { describe, expect, it } from "vitest";

import { emailWebsite, workDomains } from "./email-website";

describe("workDomains", () => {
  it("drops personal and school addresses and repeats", () => {
    expect(
      workDomains(["a@acme.com", "b@ACME.com", "c@gmail.com", "d@lehigh.edu", null]),
    ).toEqual(["acme.com"]);
  });
});

describe("emailWebsite", () => {
  it("needs exactly one domain that spells the name", () => {
    expect(emailWebsite("Blend", ["a@blend.com"])).toBe("https://blend.com");
    expect(emailWebsite("Blend", ["a@blend360.com"])).toBeNull();
    expect(emailWebsite("Blend", ["a@blend.com", "b@blend.io"])).toBeNull();
  });
});
