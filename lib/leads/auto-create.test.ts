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
  it("normalizes the name and accepts a profile URL alone", () => {
    const parsed = leadAutoCreateSchema.safeParse({
      full_name: "  Jane   Doe ",
      linkedin_url: " linkedin.com/in/jane-doe ",
      list_ids: [LIST_ID],
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.full_name).toBe("Jane Doe");
      expect(parsed.data.linkedin_url).toContain("linkedin.com/in/jane-doe");
      expect(parsed.data.domain).toBeNull();
    }
  });

  it("requires a name, a domain or profile, and a list", () => {
    expect(
      leadAutoCreateSchema.safeParse({
        full_name: "",
        domain: "acme.com",
        list_ids: [LIST_ID],
      }).success,
    ).toBe(false);
    expect(
      leadAutoCreateSchema.safeParse({
        full_name: "Jane Doe",
        domain: " ",
        list_ids: [LIST_ID],
      }).success,
    ).toBe(false);
    expect(
      leadAutoCreateSchema.safeParse({
        full_name: "Jane Doe",
        domain: "acme.com",
        list_ids: [],
      }).success,
    ).toBe(false);
  });

  it("takes both, and refuses a profile URL typed as the domain", () => {
    const base = { full_name: "Jane Doe", list_ids: [LIST_ID] };
    const both = leadAutoCreateSchema.safeParse({
      ...base,
      domain: "acme.com",
      linkedin_url: "linkedin.com/in/jane-doe",
    });
    expect(both.data?.domain).toBe("acme.com");
    expect(both.data?.linkedin_url).toContain("/in/jane-doe");

    const wrong = leadAutoCreateSchema.safeParse({
      ...base,
      domain: "linkedin.com/in/jane-doe",
    });
    expect(wrong.error?.issues[0]?.path).toEqual(["domain"]);
  });
});
