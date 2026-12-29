import { describe, expect, it } from "vitest";

import { classifyCompanyIdentifier, companyFindSchema } from "./find-schema";

const list_id = "11111111-1111-4111-8111-111111111111";

describe("classifyCompanyIdentifier", () => {
  it("reads a domain or a LinkedIn company page", () => {
    expect(classifyCompanyIdentifier("https://www.acme.com/about")).toEqual({
      kind: "domain",
      domain: "acme.com",
    });
    expect(classifyCompanyIdentifier("linkedin.com/company/acme/about")).toEqual(
      { kind: "linkedin", url: "https://www.linkedin.com/company/acme" },
    );
  });

  it("rejects a profile and a word with no dot", () => {
    expect(classifyCompanyIdentifier("linkedin.com/in/jane")).toBeNull();
    expect(classifyCompanyIdentifier("acme")).toBeNull();
  });
});

describe("companyFindSchema", () => {
  it("reports a profile URL on the LinkedIn field", () => {
    const parsed = companyFindSchema.safeParse({
      name: "Acme",
      linkedin_url: "linkedin.com/in/jane",
      list_id,
    });
    expect(parsed.error?.issues[0]).toMatchObject({
      path: ["linkedin_url"],
      message: "Paste a LinkedIn company URL.",
    });
  });
});
