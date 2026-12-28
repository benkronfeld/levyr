import { describe, expect, it } from "vitest";

import {
  readLinkedInCompanyUrl,
  readLinkedInSize,
  readNamedLinkedInPage,
} from "@/lib/companies/linkedin-size";
import { companyUpdateSchema } from "@/lib/companies/schema";

const page = (slug: string, content: string, title = "Acme | LinkedIn") => ({
  title,
  url: `https://www.linkedin.com/company/${slug}`,
  content,
  score: 1,
});

describe("readLinkedInSize", () => {
  it("reads the band from the company's own page", () => {
    expect(
      readLinkedInSize(
        [page("acme", "Company size: 501-1,000 employees")],
        "Acme",
        "acme.com",
      ),
    ).toBe("501-1,000");
    expect(
      readLinkedInSize(
        [page("acme-inc", "Website http://www.acme.com. Company size 10,001+ employees")],
        "Acme",
        "acme.com",
      ),
    ).toBe("10,001+");
  });

  it("refuses a namesake, another site, and pages that disagree", () => {
    const line = "Company size: 51-200 employees";
    expect(readLinkedInSize([page("blend", line)], "Blend", "byblend.com")).toBeNull();
    expect(
      readLinkedInSize(
        [page("acme-co", `Website myacme.com ${line}`)],
        "Acme",
        "acme.com",
      ),
    ).toBeNull();
    expect(
      readLinkedInSize(
        [page("acme", line), page("acme", "Company size: 2-10 employees")],
        "Acme",
        "acme.com",
      ),
    ).toBeNull();
    expect(readLinkedInSize([page("acme", line)], "Acme", null)).toBeNull();
  });
});

describe("readLinkedInCompanyUrl", () => {
  const page = (url: string, content = "") => ({
    title: "Acme | LinkedIn",
    url,
    content,
    score: 1,
  });

  it("returns the canonical address of the company's own page", () => {
    expect(
      readLinkedInCompanyUrl(
        [page("https://ca.linkedin.com/company/Acme/about?x=1")],
        "Acme",
        "acme.com",
      ),
    ).toBe("https://www.linkedin.com/company/acme");
  });

  it("refuses profiles, namesakes, and two candidates", () => {
    const profile = page("https://www.linkedin.com/in/acme");
    const other = page("https://www.linkedin.com/company/acme-bakery");
    expect(
      readLinkedInCompanyUrl([profile, other], "Acme", "acme.com"),
    ).toBeNull();
    expect(
      readLinkedInCompanyUrl(
        [page("https://www.linkedin.com/company/acme")],
        "Acme",
        null,
      ),
    ).toBeNull();
    expect(
      readLinkedInCompanyUrl(
        [
          page("https://www.linkedin.com/company/acme-hq", "acme.com"),
          page("https://www.linkedin.com/company/acme-inc", "acme.com"),
        ],
        "Acme",
        "acme.com",
      ),
    ).toBeNull();
  });
});

describe("company LinkedIn validation", () => {
  const parse = (linkedin_url: string) =>
    companyUpdateSchema.safeParse({ linkedin_url });

  it("accepts only a company page link", () => {
    expect(parse("linkedin.com/company/acme").data?.linkedin_url).toBe(
      "https://www.linkedin.com/company/acme",
    );
    expect(parse("").data?.linkedin_url).toBeNull();
    expect(parse("linkedin.com/in/ben").success).toBe(false);
    expect(parse("acme.com/company/acme").success).toBe(false);
  });
});

describe("a page listed under several addresses", () => {
  const page = (url: string, content: string) => ({
    title: "Stripe",
    url,
    content,
    score: 1,
  });
  const results = [
    page("https://sg.linkedin.com/company/stripe", "About us"),
    page(
      "https://www.linkedin.com/company/stripe/life",
      "1,822,855 followers • 5,001-10,000 employees",
    ),
    page(
      "https://www.linkedin.com/company/stripe-com",
      "Company size: 201-500 employees",
    ),
  ];

  it("is one page, and outranks a look-alike", () => {
    expect(readLinkedInCompanyUrl(results, "Stripe", "stripe.com")).toBe(
      "https://www.linkedin.com/company/stripe",
    );
    expect(readLinkedInSize(results, "Stripe", "stripe.com")).toBe(
      "5,001-10,000",
    );
  });
});

describe("readNamedLinkedInPage", () => {
  const titled = (slug: string, title: string) => page(slug, "Page", title);

  it("takes the page addressed by the company's name", () => {
    expect(
      readNamedLinkedInPage(
        [
          titled("microsoft-learning", "Microsoft Learn"),
          titled("microsoft", "Microsoft | LinkedIn"),
        ],
        "Microsoft",
      ),
    ).toContain("/company/microsoft");
  });

  it("takes the one page titled with the name", () => {
    expect(
      readNamedLinkedInPage(
        [titled("acmehq", "Acme Labs | LinkedIn")],
        "Acme Labs, Inc.",
      ),
    ).toContain("/company/acmehq");
  });

  it("chooses none of two namesakes, or another company", () => {
    expect(
      readNamedLinkedInPage(
        [titled("sway-io", "Sway | LinkedIn"), titled("swayco", "Sway | LinkedIn")],
        "Sway",
      ),
    ).toBeNull();
    expect(
      readNamedLinkedInPage([titled("other", "Other | LinkedIn")], "Sway"),
    ).toBeNull();
  });
});
