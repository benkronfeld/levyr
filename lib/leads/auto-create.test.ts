import { describe, expect, it } from "vitest";

import {
  classifyIdentifier,
  leadAutoCreateSchema,
} from "./auto-create";

const LIST_ID = "22222222-2222-4222-8222-222222222222";

describe("classifyIdentifier", () => {
  it("normalizes a company domain", () => {
    expect(classifyIdentifier("Acme.com")).toEqual({
      kind: "domain",
      domain: "acme.com",
    });
    expect(classifyIdentifier("https://www.acme.com/team?x=1")).toEqual({
      kind: "domain",
      domain: "acme.com",
    });
  });

  it("accepts a LinkedIn profile URL with or without a scheme", () => {
    expect(classifyIdentifier("linkedin.com/in/jane-doe")).toEqual({
      kind: "linkedin",
      url: "https://www.linkedin.com/in/jane-doe",
    });
    expect(
      classifyIdentifier("https://www.linkedin.com/in/jane-doe/"),
    ).toEqual({
      kind: "linkedin",
      url: "https://www.linkedin.com/in/jane-doe",
    });
  });

  it("rejects a LinkedIn company page", () => {
    expect(classifyIdentifier("linkedin.com/company/acme")).toEqual({
      kind: "invalid_linkedin",
    });
  });

  it("rejects unusable domains", () => {
    expect(classifyIdentifier("")).toEqual({ kind: "invalid_domain" });
    expect(classifyIdentifier("acme")).toEqual({ kind: "invalid_domain" });
    expect(classifyIdentifier("not a domain")).toEqual({
      kind: "invalid_domain",
    });
    expect(classifyIdentifier("192.168.0.1")).toEqual({
      kind: "invalid_domain",
    });
    expect(classifyIdentifier("ftp://acme.com")).toEqual({
      kind: "invalid_domain",
    });
  });
});

describe("leadAutoCreateSchema", () => {
  it("normalizes the name and keeps the identifier for classification", () => {
    const parsed = leadAutoCreateSchema.safeParse({
      full_name: "  Jane   Doe ",
      identifier: " linkedin.com/in/jane-doe ",
      list_ids: [LIST_ID],
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.full_name).toBe("Jane Doe");
      expect(parsed.data.identifier).toBe("linkedin.com/in/jane-doe");
    }
  });

  it("requires a name, an identifier, and a list", () => {
    expect(
      leadAutoCreateSchema.safeParse({
        full_name: "",
        identifier: "acme.com",
        list_ids: [LIST_ID],
      }).success,
    ).toBe(false);
    expect(
      leadAutoCreateSchema.safeParse({
        full_name: "Jane Doe",
        identifier: " ",
        list_ids: [LIST_ID],
      }).success,
    ).toBe(false);
    expect(
      leadAutoCreateSchema.safeParse({
        full_name: "Jane Doe",
        identifier: "acme.com",
        list_ids: [],
      }).success,
    ).toBe(false);
  });
});
