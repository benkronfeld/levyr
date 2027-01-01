import { describe, expect, it } from "vitest";

import type { TavilyResult } from "@/lib/providers/tavily-format";

import {
  extractLeadFromSnippet,
  findExactLinkedInResult,
  formatLinkedInLocation,
  linkedInPath,
  splitHeadline,
} from "./profile";

function result(overrides: Partial<TavilyResult> = {}): TavilyResult {
  return {
    title: "",
    url: "https://www.linkedin.com/in/jane-doe",
    content: "",
    score: 0.5,
    ...overrides,
  };
}

describe("linkedInPath", () => {
  it("reads a profile and a company slug", () => {
    expect(linkedInPath("https://www.linkedin.com/in/jane-doe")).toEqual({
      kind: "profile",
      slug: "jane-doe",
    });
    expect(linkedInPath("https://uk.linkedin.com/company/acme/?x=1")).toEqual({
      kind: "company",
      slug: "acme",
    });
  });

  it("rejects other hosts and sections", () => {
    expect(linkedInPath("https://example.com/in/jane").kind).toBeNull();
    expect(linkedInPath("https://www.linkedin.com/posts/jane_x").kind).toBeNull();
    expect(linkedInPath("not a url")).toEqual({ kind: null, slug: null });
  });
});

describe("findExactLinkedInResult", () => {
  const others = [
    result({
      title: "Jane Doe - Product Leader",
      url: "https://www.linkedin.com/in/jane-doe-2",
    }),
    result({
      title: "Jane Doe - Designer",
      url: "https://il.linkedin.com/in/jane-doe/ar",
    }),
    result({
      title: "Jane Doe - Engineer",
      url: "https://www.linkedin.com/in/jane-doe",
    }),
  ];

  it("returns only the pasted page, never a namesake", () => {
    expect(findExactLinkedInResult(others, "profile", "jane-doe")?.title).toBe(
      "Jane Doe - Engineer",
    );
  });

  it("matches a locale subdomain and a locale path suffix", () => {
    expect(
      findExactLinkedInResult(others.slice(0, 2), "profile", "jane-doe")?.url,
    ).toBe("https://il.linkedin.com/in/jane-doe/ar");
  });

  it("returns null when the page is absent", () => {
    expect(findExactLinkedInResult(others, "company", "jane-doe")).toBeNull();
    expect(findExactLinkedInResult(others, "profile", "someone-else")).toBeNull();
  });
});

describe("splitHeadline", () => {
  it("splits on the last ' at '", () => {
    expect(splitHeadline("Chairman and CEO at Microsoft")).toEqual({
      jobTitle: "Chairman and CEO",
      company: "Microsoft",
    });
  });

  it("splits a two-part comma headline", () => {
    expect(
      splitHeadline("Finance and Accounting Major, Lehigh University"),
    ).toEqual({
      jobTitle: "Finance and Accounting Major",
      company: "Lehigh University",
    });
  });

  it("does not invent a company from a pipe-separated or 3-part headline", () => {
    expect(
      splitHeadline("Product Leader | Bloomberg, Condé Nast | Founder"),
    ).toEqual({
      jobTitle: "Product Leader | Bloomberg, Condé Nast | Founder",
      company: null,
    });
    expect(
      splitHeadline("Chair, Gates Foundation and Founder, Breakthrough Energy"),
    ).toEqual({
      jobTitle: "Chair, Gates Foundation and Founder, Breakthrough Energy",
      company: null,
    });
  });
});

describe("formatLinkedInLocation", () => {
  it("keeps every part, including the country", () => {
    expect(formatLinkedInLocation("Toronto, Ontario, Canada")).toBe(
      "Toronto, Ontario, Canada",
    );
    expect(formatLinkedInLocation("Boston, Massachusetts, United States")).toBe(
      "Boston, Massachusetts, United States",
    );
  });

  it("removes quotes, extra whitespace and empty parts", () => {
    expect(formatLinkedInLocation(' "Boston ,  , Massachusetts," ')).toBe(
      "Boston, Massachusetts",
    );
  });

  it("keeps a city and state or a metro area as written", () => {
    expect(formatLinkedInLocation("Boston, MA")).toBe("Boston, MA");
    expect(formatLinkedInLocation("Greater Boston")).toBe("Greater Boston");
    expect(formatLinkedInLocation("San Francisco Bay Area")).toBe(
      "San Francisco Bay Area",
    );
  });

  it("ignores a blank value", () => {
    expect(formatLinkedInLocation(null)).toBeNull();
    expect(formatLinkedInLocation("   ")).toBeNull();
  });
});

describe("extractLeadFromSnippet", () => {
  it("reads a name and headline from the title alone", () => {
    expect(
      extractLeadFromSnippet(
        result({
          title:
            "Daniel Cohen - Finance and Accounting Major, Lehigh University ...",
          content:
            "Graduated Lehigh University with major in Finance and Accounting in the College of Business.",
        }),
      ),
    ).toEqual({
      full_name: "Daniel Cohen",
      company: "Lehigh University",
      job_title: "Finance and Accounting Major",
      location: null,
    });
  });

  it("treats a sparse title's segment as the employer, not a job title", () => {
    expect(
      extractLeadFromSnippet(
        result({
          title: "Dario Amodei - Anthropic | LinkedIn",
          content:
            "# Sign in to view Dario's full profile\nDario can introduce you to 7 people at Anthropic\nNew to LinkedIn? Join now",
        }),
      ),
    ).toEqual({
      full_name: "Dario Amodei",
      company: "Anthropic",
      job_title: null,
      location: null,
    });
  });

  it("keeps a sparse title's role word as the job title", () => {
    expect(
      extractLeadFromSnippet(
        result({
          title: "Jane Doe - CEO | LinkedIn",
          content: "Jane Doe is a founder and leader.",
        }),
      ),
    ).toEqual({
      full_name: "Jane Doe",
      company: null,
      job_title: "CEO",
      location: null,
    });
  });

  it("reads the heading, headline, and current experience entry", () => {
    expect(
      extractLeadFromSnippet(
        result({
          title: "Daniel Cohen - Sports, Media & Finance Executive - LinkedIn",
          content: [
            "## Experience",
            "- Executive Vice President, Global Media Rights Consulting at Octagon (Aug 2017 to present)",
            "- Managing Partner at MP & Silva (Jan 2015 to Aug 2017)",
            "",
            "# Daniel Cohen",
            "",
            "Headline: Executive Vice President Global Media Rights Consulting Octagon",
            "Location: New York, New York, United States",
          ].join("\n"),
        }),
      ),
    ).toEqual({
      full_name: "Daniel Cohen",
      company: "Octagon",
      job_title: "Executive Vice President, Global Media Rights Consulting",
      location: "New York, New York, United States",
    });
  });

  it("leaves fields the snippet does not state as null", () => {
    expect(
      extractLeadFromSnippet(
        result({ title: "Jane Doe | LinkedIn", content: "" }),
      ),
    ).toEqual({
      full_name: "Jane Doe",
      company: null,
      job_title: null,
      location: null,
    });
  });

  it("prefers the role the headline names over a newer side role", () => {
    expect(
      extractLeadFromSnippet(
        result({
          title: "Jane Doe - CEO at Alphabet",
          content: [
            "# Jane Doe",
            "Headline: CEO at Alphabet",
            "",
            "## Experience",
            "- Advisor at Beta (2025 to present)",
            "- Chief Executive Officer at Alphabet (2018 to present)",
          ].join("\n"),
        }),
      ),
    ).toEqual({
      full_name: "Jane Doe",
      company: "Alphabet",
      job_title: "Chief Executive Officer",
      location: null,
    });
  });

  it("prefers the longer-held role when the headline does not choose", () => {
    expect(
      extractLeadFromSnippet(
        result({
          title: "Jane Doe | LinkedIn",
          content: [
            "# Jane Doe",
            "## Experience",
            "- Advisor at Beta (2025 to present)",
            "- Chief Executive Officer at Alphabet (2018 to present)",
          ].join("\n"),
        }),
      ),
    ).toMatchObject({
      company: "Alphabet",
      job_title: "Chief Executive Officer",
    });
  });

  it("keeps an advisor role the headline presents as primary", () => {
    expect(
      extractLeadFromSnippet(
        result({
          title: "Jane Doe - Advisor at Beta",
          content: [
            "# Jane Doe",
            "Headline: Advisor at Beta",
            "## Experience",
            "- Advisor at Beta (2025 to present)",
            "- Chief Executive Officer at Alphabet (2018 to present)",
          ].join("\n"),
        }),
      ),
    ).toMatchObject({ company: "Beta", job_title: "Advisor" });
  });

  it("uses the About text when the headline lists skills", () => {
    expect(
      extractLeadFromSnippet(
        result({
          title: "Jane Doe - Founder | Investor",
          content: [
            "# Jane Doe",
            "Headline: Founder | Investor",
            "## About",
            "I am the founder and CEO of Alphabet. I also advise early-stage startups.",
            "## Experience",
            "- Advisor at Beta (2025 to present)",
            "- Founder and CEO at Alphabet (2018 to present)",
          ].join("\n"),
        }),
      ),
    ).toMatchObject({
      company: "Alphabet",
      job_title: "Founder and CEO",
    });
  });

  it("trusts a headline company the experience list does not show", () => {
    expect(
      extractLeadFromSnippet(
        result({
          title: "Jane Doe - CEO at Alphabet",
          content: [
            "Headline: CEO at Alphabet",
            "## Experience",
            "- Advisor at Beta (2025 to present)",
            "- Board Member at Gamma (2023 to present)",
          ].join("\n"),
        }),
      ),
    ).toMatchObject({ company: "Alphabet", job_title: "CEO" });
  });

  it("does not treat a former headline role as current", () => {
    expect(
      extractLeadFromSnippet(
        result({
          title: "Jane Doe - Former CEO at Alphabet",
          content: [
            "# Jane Doe",
            "Headline: Former CEO at Alphabet",
            "## Experience",
            "- Head of Sales at Gamma (2015 to 2024)",
          ].join("\n"),
        }),
      ),
    ).toMatchObject({ company: "Gamma", job_title: "Head of Sales" });
  });
});
