import { describe, expect, it } from "vitest";

import { linkedinProfileUrl, splitFullName } from "./names";

describe("splitFullName", () => {
  it("splits first and last names", () => {
    expect(splitFullName("Jane Doe")).toEqual({ first: "Jane", last: "Doe" });
    expect(splitFullName("Mary Jane Watson")).toEqual({
      first: "Mary",
      middle: "Jane",
      last: "Watson",
    });
  });

  it("drops titles, nicknames and credentials, and keeps surname particles", () => {
    expect(splitFullName('Dr. Robert "Bob" Q. Smith Jr., PhD')).toEqual({
      first: "Robert",
      middle: "Q",
      last: "Smith",
    });
    expect(splitFullName("Anna van der Berg")).toEqual({
      first: "Anna",
      last: "van der Berg",
    });
    expect(splitFullName("Doe, Jane")).toEqual({ first: "Jane", last: "Doe" });
    expect(splitFullName("Jane Doe (she/her) MBA")).toEqual({
      first: "Jane",
      last: "Doe",
    });
  });

  it("refuses a single-token name", () => {
    expect(splitFullName("Cher")).toBeNull();
    expect(splitFullName("   ")).toBeNull();
  });
});
describe("linkedinProfileUrl", () => {
  it("builds a profile URL from a slug", () => {
    expect(linkedinProfileUrl("jane-doe")).toBe(
      "https://www.linkedin.com/in/jane-doe",
    );
    expect(linkedinProfileUrl("/jane-doe/")).toBe(
      "https://www.linkedin.com/in/jane-doe",
    );
  });

  it("passes a full URL through", () => {
    expect(linkedinProfileUrl("https://www.linkedin.com/in/jane-doe")).toBe(
      "https://www.linkedin.com/in/jane-doe",
    );
  });
});
