import { describe, expect, it } from "vitest";

import type { TavilyResult } from "@/lib/providers/tavily-format";
import { resultsCorpus } from "@/lib/providers/tavily-format";

import {
  buildCompanyAutofillPrompt,
  buildLeadAutofillPrompt,
  cleanAutoText,
  companyAutofillQuery,
  groundCompanyDomain,
  groundLinkedInUrl,
  groundTags,
  groundLocation,
  groundSize,
  groundWebsite,
  leadAutofillQuery,
  missingCompanyFields,
  missingLeadFields,
  COMPANY_AUTOFILL_INSTRUCTIONS,
  LEAD_AUTOFILL_INSTRUCTIONS,
} from "./prompts";

const RESULTS: TavilyResult[] = [
  {
    title: "Jane Doe - Chief Technology Officer at Acme Robotics",
    url: "https://www.acme.com/about",
    content:
      "Jane Doe is the Chief Technology Officer at Acme Robotics in Boston, MA. " +
      "Acme Robotics has 51-200 employees. Profile: https://www.linkedin.com/in/jane-doe",
    score: 0.9,
  },
];

describe("cleanAutoText", () => {
  it("trims, collapses whitespace, and keeps one line", () => {
    expect(cleanAutoText("  Acme\n  Robotics\tInc ", 200)).toBe(
      "Acme Robotics Inc",
    );
  });

  it("strips surrounding quotes", () => {
    expect(cleanAutoText('"Acme Robotics"', 200)).toBe("Acme Robotics");
    expect(cleanAutoText("“Chief Technology Officer”", 200)).toBe(
      "Chief Technology Officer",
    );
  });

  it("returns null for an empty value", () => {
    expect(cleanAutoText(null, 200)).toBeNull();
    expect(cleanAutoText("   ", 200)).toBeNull();
    expect(cleanAutoText("\n\t", 200)).toBeNull();
  });

  it("rejects a value over the cap instead of truncating it", () => {
    expect(cleanAutoText("a".repeat(201), 200)).toBeNull();
    expect(cleanAutoText("a".repeat(200), 200)).toBe("a".repeat(200));
  });
});

describe("missing fields", () => {
  it("lists every empty lead field in display order", () => {
    expect(
      missingLeadFields({
        job_title: null,
        company: null,
        location: null,
        email: null,
        linkedin_url: null,
        priority: null,
      }),
    ).toEqual([
      "job_title",
      "company",
      "location",
      "email",
      "linkedin_url",
      "priority",
    ]);
  });

  it("keeps only the empty lead fields and treats blanks as empty", () => {
    expect(
      missingLeadFields({
        job_title: "CTO",
        company: "   ",
        location: "Boston, MA",
        email: "jane@acme.com",
        linkedin_url: null,
        priority: "low",
      }),
    ).toEqual(["company", "linkedin_url"]);
  });

  it("lists every empty company field in display order", () => {
    expect(
      missingCompanyFields({
        website: null,
        location: "",
        industry: null,
        size: null,
        linkedin_url: null,
        tags: [],
      }),
    ).toEqual([
      "website",
      "location",
      "industry",
      "size",
      "linkedin_url",
      "tags",
    ]);
    expect(
      missingCompanyFields({
        website: "https://acme.com",
        location: "Boston, MA",
        industry: "Fintech",
        size: "51-200",
        linkedin_url: "https://www.linkedin.com/company/acme",
        tags: [{}],
      }),
    ).toEqual([]);
  });
});

describe("groundTags", () => {
  const tags = [{ name: "Robotics" }, { name: "Fintech" }];

  it("keeps only existing tags the results state for this company", () => {
    expect(
      groundTags(
        ["robotics", "Fintech", "Invented"],
        tags,
        RESULTS,
        "Acme Robotics",
      ),
    ).toEqual([{ name: "Robotics" }]);
  });

  it("ignores a result that does not name the company", () => {
    expect(groundTags(["Robotics"], tags, RESULTS, "Globex")).toEqual([]);
    expect(groundTags(null, tags, RESULTS, "Acme Robotics")).toEqual([]);
  });
});

describe("groundLinkedInUrl", () => {
  it("accepts a profile URL tied to the person in the results", () => {
    expect(
      groundLinkedInUrl("https://www.linkedin.com/in/jane-doe", RESULTS),
    ).toBe("https://www.linkedin.com/in/jane-doe");
  });

  it("accepts a profile that names the person and their employer", () => {
    expect(
      groundLinkedInUrl("https://www.linkedin.com/in/jane-doe", RESULTS, {
        fullName: "Jane Doe",
        companies: ["Acme Robotics"],
      }),
    ).toBe("https://www.linkedin.com/in/jane-doe");
  });

  it("accepts a locale subdomain and canonicalizes it", () => {
    const results: TavilyResult[] = [
      {
        ...RESULTS[0],
        url: "https://il.linkedin.com/in/jane-doe",
      },
    ];
    expect(
      groundLinkedInUrl("https://il.linkedin.com/in/jane-doe", results),
    ).toBe("https://www.linkedin.com/in/jane-doe");
  });

  it("rejects a company page", () => {
    const results: TavilyResult[] = [
      { ...RESULTS[0], url: "https://www.linkedin.com/company/acme" },
    ];
    expect(
      groundLinkedInUrl("https://www.linkedin.com/company/acme", results),
    ).toBeNull();
  });

  it("rejects a profile that is not in the results", () => {
    expect(
      groundLinkedInUrl("https://www.linkedin.com/in/someone-else", RESULTS),
    ).toBeNull();
  });

  it("rejects a namesake profile that does not name this employer", () => {
    const results: TavilyResult[] = [
      RESULTS[0],
      {
        title: "Jane Doe - Chief Astronaut at Initech",
        url: "https://www.linkedin.com/in/jane-doe-2",
        content: "Jane Doe is the Chief Astronaut at Initech.",
        score: 0.8,
      },
    ];
    expect(
      groundLinkedInUrl("https://www.linkedin.com/in/jane-doe-2", results, {
        fullName: "Jane Doe",
        companies: ["Acme Robotics"],
      }),
    ).toBeNull();
  });

  it("rejects a non-LinkedIn URL", () => {
    expect(groundLinkedInUrl("https://acme.com/in/jane", RESULTS)).toBeNull();
    expect(groundLinkedInUrl(null, RESULTS)).toBeNull();
  });
});

describe("groundCompanyDomain", () => {
  it("accepts a bare domain that appears in the results", () => {
    expect(groundCompanyDomain("acme.com", RESULTS)).toBe("acme.com");
  });

  it("accepts a URL and reduces it to the bare host", () => {
    expect(
      groundCompanyDomain("https://www.acme.com/about", RESULTS, {
        fullName: "Jane Doe",
        companies: ["Acme Robotics"],
      }),
    ).toBe("acme.com");
  });

  it("rejects social, directory, and LinkedIn hosts", () => {
    const results: TavilyResult[] = [
      RESULTS[0],
      {
        title: "Jane Doe on LinkedIn",
        url: "https://www.linkedin.com/in/jane-doe",
        content: "Profile: https://www.crunchbase.com/acme",
        score: 0.7,
      },
    ];
    expect(groundCompanyDomain("linkedin.com", results)).toBeNull();
    expect(groundCompanyDomain("crunchbase.com", results)).toBeNull();
    expect(groundCompanyDomain("facebook.com", results)).toBeNull();
  });

  it("rejects a domain that is not in the results", () => {
    expect(groundCompanyDomain("example.com", RESULTS)).toBeNull();
  });

  it("rejects another company with the same name when the person is elsewhere", () => {
    const results: TavilyResult[] = [
      {
        title: "Adam Goldstein - Founder & CEO at Sway",
        url: "https://www.linkedin.com/in/goldsteinadamm",
        content:
          "Adam Goldstein is the Founder and CEO of SWAY (Visit trysway.co for offsites).",
        score: 0.9,
      },
      {
        title: "Sway - Returns as a Service",
        url: "https://sway.com",
        content: "Sway is a branded returns network for ecommerce brands.",
        score: 0.5,
      },
    ];

    expect(
      groundCompanyDomain("trysway.co", results, {
        fullName: "Adam Goldstein",
        companies: ["Sway"],
      }),
    ).toBe("trysway.co");

    expect(
      groundCompanyDomain("sway.com", results, {
        fullName: "Adam Goldstein",
        companies: ["Sway"],
      }),
    ).toBeNull();
  });
});

describe("groundWebsite", () => {
  it("accepts the company's official site and normalizes it", () => {
    expect(groundWebsite("https://www.acme.com", RESULTS, "Acme Robotics")).toBe(
      "https://www.acme.com/",
    );
    expect(groundWebsite("acme.com", RESULTS, "Acme Robotics")).toBe(
      "https://acme.com/",
    );
  });

  it("rejects directory and social hosts", () => {
    const results: TavilyResult[] = [
      RESULTS[0],
      {
        title: "Acme Robotics - Yelp",
        url: "https://www.yelp.com/biz/acme-robotics",
        content: "Acme Robotics reviews.",
        score: 0.6,
      },
      {
        title: "Acme Robotics on Facebook",
        url: "https://www.facebook.com/acmerobotics",
        content: "Acme Robotics page.",
        score: 0.5,
      },
      {
        title: "Acme on LinkedIn",
        url: "https://www.linkedin.com/company/acme",
        content: "Acme company page.",
        score: 0.4,
      },
    ];
    expect(
      groundWebsite("https://www.yelp.com/biz/acme-robotics", results, "Acme Robotics"),
    ).toBeNull();
    expect(
      groundWebsite("https://www.facebook.com/acmerobotics", results, "Acme Robotics"),
    ).toBeNull();
    expect(
      groundWebsite("https://www.linkedin.com/company/acme", results, "Acme"),
    ).toBeNull();
  });

  it("rejects a host that is not in the results", () => {
    expect(groundWebsite("https://example.com", RESULTS, "Acme Robotics")).toBeNull();
  });

  it("accepts a grounded acronym domain when the results name and locate the company", () => {
    const results: TavilyResult[] = [
      {
        title: "Alphabet Inc",
        url: "https://abc.xyz/investor",
        content:
          "Alphabet Inc is the parent of Google. Headquarters: Mountain View, CA.",
        score: 0.8,
      },
    ];
    expect(
      groundWebsite("https://abc.xyz", results, "Alphabet", {
        locations: ["Mountain View, CA"],
      }),
    ).toBe("https://abc.xyz/");
  });

  it("rejects a grounded unrelated host when the company is not named", () => {
    const results: TavilyResult[] = [
      {
        title: "Acme sells equipment",
        url: "https://acme.com",
        content: "Acme sells equipment.",
        score: 0.7,
      },
    ];
    expect(groundWebsite("https://acme.com", results, "Globex")).toBeNull();
  });

  it("refuses a one-word name that no other fact pins to a company", () => {
    const results: TavilyResult[] = [
      {
        title: "Sway - Returns as a Service",
        url: "https://sway.com",
        content: "Sway is a branded returns network for ecommerce brands.",
        score: 0.7,
      },
    ];
    expect(groundWebsite("https://sway.com", results, "Sway")).toBeNull();
  });

  it("uses the location to pick the right company when the name is shared", () => {
    const results: TavilyResult[] = [
      {
        title: "Sway - Private events in Berkeley",
        url: "https://trysway.co",
        content:
          "Sway runs private event marketing for venues. Based in Berkeley, CA.",
        score: 0.8,
      },
      {
        title: "Sway - Returns as a Service",
        url: "https://sway.com",
        content: "Sway is a branded returns network based in Los Angeles, CA.",
        score: 0.6,
      },
    ];

    expect(
      groundWebsite("https://trysway.co", results, "Sway", {
        locations: ["Berkeley, CA"],
      }),
    ).toBe("https://trysway.co/");

    expect(
      groundWebsite("https://sway.com", results, "Sway", {
        locations: ["Berkeley, CA"],
      }),
    ).toBeNull();
  });
});

describe("groundLocation and groundSize", () => {
  it("accepts a location whose words appear in the results", () => {
    const corpus = resultsCorpus(RESULTS);
    expect(groundLocation("Boston, MA", corpus)).toBe("Boston, MA");
    expect(groundLocation("Seattle, WA", corpus)).toBeNull();
    expect(groundLocation("Boston, California", corpus)).toBeNull();
  });

  it("accepts an employee band only when every number is stated", () => {
    const corpus = resultsCorpus(RESULTS);
    expect(groundSize("51-200", corpus)).toBe("51-200");
    expect(groundSize("51-500", corpus)).toBeNull();
    expect(groundSize("about 200", corpus)).toBe("about 200");
    expect(groundSize("large", corpus)).toBeNull();
  });
});

describe("search queries", () => {
  it("quotes the name and adds a known company", () => {
    expect(
      leadAutofillQuery({
        full_name: "Jane Doe",
        company: "Acme Robotics",
        email: null,
      }),
    ).toBe('"Jane Doe" Acme Robotics');
  });

  it("uses a work email domain when no company is known", () => {
    expect(
      leadAutofillQuery({
        full_name: "Jane Doe",
        company: null,
        email: "jane@acme.com",
      }),
    ).toBe('"Jane Doe" acme.com');
  });

  it("ignores a personal email domain", () => {
    expect(
      leadAutofillQuery({
        full_name: "Jane Doe",
        company: "  ",
        email: "jane@gmail.com",
      }),
    ).toBe('"Jane Doe"');
  });

  it("quotes the company and prefers its website host", () => {
    expect(
      companyAutofillQuery({
        name: "Acme Robotics",
        website: "https://www.acme.com/about",
        location: "Boston, MA",
      }),
    ).toBe('"Acme Robotics" acme.com');
  });

  it("falls back to the location, then to a generic company search", () => {
    expect(
      companyAutofillQuery({
        name: "Acme Robotics",
        website: null,
        location: "Boston, MA",
      }),
    ).toBe('"Acme Robotics" Boston, MA');

    expect(
      companyAutofillQuery({
        name: "Acme Robotics",
        website: null,
        location: null,
      }),
    ).toBe('"Acme Robotics" company');
  });
});

describe("prompts", () => {
  it("grounds the lead prompt in the supplied results", () => {
    const prompt = buildLeadAutofillPrompt({
      fullName: "Jane Doe",
      company: "Acme Robotics",
      results: RESULTS,
    });

    expect(prompt).toContain("Person: Jane Doe");
    expect(prompt).toContain("Known company: Acme Robotics");
    expect(prompt).toContain("https://www.acme.com/about");
    expect(prompt).toContain("Chief Technology Officer");
  });

  it("grounds the company prompt in the supplied results", () => {
    const prompt = buildCompanyAutofillPrompt({
      companyName: "Acme Robotics",
      website: null,
      location: null,
      results: RESULTS,
    });

    expect(prompt).toContain("Company: Acme Robotics");
    expect(prompt).toContain("Known website: unknown");
    expect(prompt).toContain("https://www.acme.com/about");
  });

  it("states the grounding rules", () => {
    expect(LEAD_AUTOFILL_INSTRUCTIONS).toContain(
      "Use only the supplied search results.",
    );
    expect(LEAD_AUTOFILL_INSTRUCTIONS).toContain("company_domain");
    expect(LEAD_AUTOFILL_INSTRUCTIONS).toContain("linkedin.com/in/");
    expect(LEAD_AUTOFILL_INSTRUCTIONS).toContain("City, State");
    expect(COMPANY_AUTOFILL_INSTRUCTIONS).toContain(
      "employee-count band",
    );
    expect(COMPANY_AUTOFILL_INSTRUCTIONS).toContain(
      "Use only the supplied search results.",
    );
  });
});
