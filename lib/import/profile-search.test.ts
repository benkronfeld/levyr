import { describe, expect, it } from "vitest";

import type { TavilyResult } from "@/lib/providers/tavily-format";

import { selectLinkedInProfileUrl } from "./profile-search";

function result(overrides: Partial<TavilyResult> = {}): TavilyResult {
  return {
    title: "Dario Amodei - Co-Founder and CEO - Anthropic | LinkedIn",
    url: "https://www.linkedin.com/in/dario-amodei",
    content:
      "Dario Amodei. Co-Founder and Chief Executive Officer at Anthropic. San Francisco Bay Area.",
    score: 0.9,
    ...overrides,
  };
}

const EVIDENCE = { fullName: "Dario Amodei", companies: ["Anthropic"] };

describe("selectLinkedInProfileUrl", () => {
  it("accepts a profile that names the person and a known employer", () => {
    expect(selectLinkedInProfileUrl([result()], EVIDENCE)).toBe(
      "https://www.linkedin.com/in/dario-amodei",
    );
  });

  it("rejects a LinkedIn company page", () => {
    expect(
      selectLinkedInProfileUrl(
        [result({ url: "https://www.linkedin.com/company/anthropic" })],
        EVIDENCE,
      ),
    ).toBeNull();
  });

  it("rejects a namesake whose result names a different employer", () => {
    expect(
      selectLinkedInProfileUrl(
        [
          result({
            title: "Dario Amodei - Engineer - OtherCorp | LinkedIn",
            content: "Dario Amodei. Engineer at OtherCorp.",
          }),
        ],
        EVIDENCE,
      ),
    ).toBeNull();
  });

  it("rejects a profile result that does not name the employer", () => {
    expect(
      selectLinkedInProfileUrl(
        [
          result({
            title: "Dario Amodei | LinkedIn",
            content: "Dario Amodei is an AI researcher.",
          }),
        ],
        EVIDENCE,
      ),
    ).toBeNull();
  });

  it("requires a known employer to disambiguate the person", () => {
    expect(
      selectLinkedInProfileUrl([result()], {
        fullName: "Dario Amodei",
        companies: [null],
      }),
    ).toBeNull();
  });

  it("ignores a legal suffix in the employer evidence", () => {
    expect(
      selectLinkedInProfileUrl([result()], {
        fullName: "Dario Amodei",
        companies: ["Anthropic, Inc."],
      }),
    ).toBe("https://www.linkedin.com/in/dario-amodei");
  });

  it("skips a non-profile result before a usable profile", () => {
    const companyPage = result({
      url: "https://www.linkedin.com/company/anthropic",
    });
    expect(selectLinkedInProfileUrl([companyPage, result()], EVIDENCE)).toBe(
      "https://www.linkedin.com/in/dario-amodei",
    );
  });
});
