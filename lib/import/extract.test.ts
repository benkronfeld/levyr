import { describe, expect, it } from "vitest";

import {
  groundLeadExtraction,
  isGroundedText,
} from "./extract";
import type { TavilyResult } from "@/lib/providers/tavily-format";

const RESULTS: TavilyResult[] = [
  {
    title: "Jane Doe - Product Designer at Acme Corporation",
    url: "https://acme.com/team/jane",
    content:
      "Jane Doe is a product designer at Acme Corporation in Boston. She previously worked at Globex. Acme Corporation is a design studio.",
    score: 0.9,
  },
  {
    title: "Acme Corporation",
    url: "https://www.acme.com/about",
    content:
      "Acme Corporation is headquartered in Boston, Massachusetts and has 51-200 employees.",
    score: 0.8,
  },
];

describe("isGroundedText", () => {
  it("requires an exact phrase in exact mode", () => {
    const corpus = "Jane Doe is a designer at Acme.";

    expect(isGroundedText("Jane Doe", corpus, "exact", 200)).toBe("Jane Doe");
    expect(isGroundedText("Jane Do", corpus, "exact", 200)).toBeNull();
  });

  it("requires every meaningful token in token mode", () => {
    const corpus = "Acme Corporation builds design tools.";

    expect(
      isGroundedText("Acme Corporation", corpus, "tokens", 200),
    ).toBe("Acme Corporation");
    expect(isGroundedText("Acme Globex", corpus, "tokens", 200)).toBeNull();
  });

  it("collapses whitespace and single-lines values", () => {
    expect(
      isGroundedText("  Acme\nCorporation ", "Acme Corporation", "exact", 200),
    ).toBe("Acme Corporation");
  });

  it("rejects values that only echo LinkedIn", () => {
    expect(
      isGroundedText("LinkedIn", "Visit LinkedIn for details", "exact", 200),
    ).toBeNull();
  });
});

describe("groundLeadExtraction", () => {
  it("keeps only grounded fields", () => {
    expect(
      groundLeadExtraction(
        {
          full_name: "Jane Doe",
          company: "Acme Corporation",
          job_title: "Product Designer",
          location: "Boston, MA",
          company_domain: "acme.com",
        },
        RESULTS,
      ),
    ).toEqual({
      full_name: "Jane Doe",
      company: "Acme Corporation",
      job_title: "Product Designer",
      location: "Boston, MA",
      company_domain: "acme.com",
    });
  });

  it("drops ungrounded fields to null", () => {
    expect(
      groundLeadExtraction(
        {
          full_name: "Jane Doe",
          company: "Globex",
          job_title: "Chief Astronaut",
          location: "Seattle, WA",
          company_domain: "globex.com",
        },
        RESULTS,
      ),
    ).toEqual({
      full_name: "Jane Doe",
      company: "Globex",
      job_title: null,
      location: null,
      company_domain: null,
    });

    expect(
      groundLeadExtraction(
        {
          full_name: "John Smith",
          company: null,
          job_title: null,
          location: null,
          company_domain: null,
        },
        RESULTS,
      ),
    ).toEqual({
      full_name: null,
      company: null,
      job_title: null,
      location: null,
      company_domain: null,
    });
  });

  it("rejects social and aggregator domains", () => {
    expect(
      groundLeadExtraction(
        {
          full_name: "Jane Doe",
          company: "Acme Corporation",
          job_title: null,
          location: null,
          company_domain: "linkedin.com",
        },
        RESULTS,
      ).company_domain,
    ).toBeNull();
  });
});
