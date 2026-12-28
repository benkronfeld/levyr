import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parseCompanyData } from "./generect-company";

const data = {
  name: "Acme",
  domain: "acme.com",
  website: "https://www.acme.com",
  industry: "Financial Services",
  headcount_range: "5001-10 000",
  hq_city: "Boston",
  hq_state: "Massachusetts",
  hq_country: "United States",
  hq_country_code: "US",
  linkedin_link: "https://www.linkedin.com/company/acme/",
};

describe("parseCompanyData", () => {
  it("labels size, headquarters, industry and LinkedIn page", () => {
    expect(parseCompanyData({ data }, { domain: "acme.com" })).toEqual({
      domain: "acme.com",
      industry: "Financial Services",
      size: "5,001-10,000",
      location: "Boston, Massachusetts",
      linkedin_url: expect.stringContaining("linkedin.com/company/acme"),
    });
  });

  it("names the country outside the US", () => {
    const found = parseCompanyData(
      {
        data: {
          ...data,
          hq_city: "Paris",
          hq_country: "France",
          hq_country_code: "FR",
          headcount_range: "10 000+",
        },
      },
      { domain: "acme.com" },
    );
    expect(found).toMatchObject({ location: "Paris, France", size: "10,000+" });
  });

  it("gives the domain a LinkedIn page states", () => {
    const page = "https://www.linkedin.com/company/acme";
    expect(parseCompanyData({ data }, { linkedin_url: page })?.domain).toBe(
      "acme.com",
    );
    expect(
      parseCompanyData({ data }, { linkedin_url: `${page}-labs` }),
    ).toBeNull();
  });

  it("refuses another company's record", () => {
    expect(parseCompanyData({ data }, { domain: "acme.io" })).toBeNull();
  });

  it("leaves what is not stated blank", () => {
    expect(
      parseCompanyData(
        { data: { domain: "acme.com", headcount_range: "self-employed" } },
        { domain: "acme.com" },
      ),
    ).toEqual({
      domain: "acme.com",
      industry: null,
      size: null,
      location: null,
      linkedin_url: null,
    });
  });
});
