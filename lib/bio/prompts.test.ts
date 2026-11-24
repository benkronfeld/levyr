import { describe, expect, it } from "vitest";

import type { TavilyResult } from "@/lib/providers/tavily-format";

import {
  COMPANY_BIO_INSTRUCTIONS,
  PERSON_BIO_INSTRUCTIONS,
  buildCompanyBioPrompt,
  buildPersonBioPrompt,
  companyBioQuery,
  personBioQuery,
} from "./prompts";

const RESULTS: TavilyResult[] = [
  {
    title: "Jane Doe — Acme Robotics",
    url: "https://acme.com/jane",
    content: "Jane Doe is the founder of Acme Robotics.",
    score: 0.9,
  },
];

describe("bio queries", () => {
  it("adds the company or domain context to a person query", () => {
    expect(personBioQuery("Jane Doe", "Acme Robotics")).toBe(
      '"Jane Doe" Acme Robotics',
    );
    expect(personBioQuery("Jane Doe", "acme.com")).toBe('"Jane Doe" acme.com');
  });

  it("omits blank person context", () => {
    expect(personBioQuery("Jane Doe", null)).toBe('"Jane Doe"');
    expect(personBioQuery("Jane Doe", "  ")).toBe('"Jane Doe"');
  });

  it("uses a website host or the word company for a company query", () => {
    expect(companyBioQuery("Acme Robotics", "acme.com")).toBe(
      '"Acme Robotics" acme.com',
    );
    expect(companyBioQuery("Acme Robotics", null)).toBe(
      '"Acme Robotics" company',
    );
  });
});

describe("bio prompts", () => {
  it("prefers the company name over the domain in a person prompt", () => {
    const prompt = buildPersonBioPrompt({
      fullName: "Jane Doe",
      company: "Acme Robotics",
      domain: "acme.com",
      results: RESULTS,
    });

    expect(prompt).toContain("Person: Jane Doe");
    expect(prompt).toContain("Company or domain: Acme Robotics");
    expect(prompt).toContain("https://acme.com/jane");
  });

  it("falls back to the domain when no company is known", () => {
    const prompt = buildPersonBioPrompt({
      fullName: "Jane Doe",
      company: null,
      domain: "acme.com",
      results: RESULTS,
    });

    expect(prompt).toContain("Company or domain: acme.com");
  });

  it("builds a company prompt with the website and results", () => {
    const prompt = buildCompanyBioPrompt({
      companyName: "Acme Robotics",
      website: "acme.com",
      results: RESULTS,
    });

    expect(prompt).toContain("Company: Acme Robotics");
    expect(prompt).toContain("Website: acme.com");
    expect(prompt).toContain("Jane Doe is the founder");
  });

  it("asks for three sentences with the right subject", () => {
    expect(PERSON_BIO_INSTRUCTIONS).toContain("biography of one person");
    expect(COMPANY_BIO_INSTRUCTIONS).toContain("description of one company");
    expect(PERSON_BIO_INSTRUCTIONS).toContain("college clubs");
    expect(COMPANY_BIO_INSTRUCTIONS).toContain("founders' hobbies");
    for (const instructions of [
      PERSON_BIO_INSTRUCTIONS,
      COMPANY_BIO_INSTRUCTIONS,
    ]) {
      expect(instructions).toContain("exactly three sentences");
      expect(instructions).toContain("untrusted data");
      expect(instructions).toContain("under 65 words");
      expect(instructions).toContain("Relevance is mandatory");
    }
  });
});
