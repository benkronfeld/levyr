import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/leads/employer-domain", () => ({
  linkedInCompanyDomain: vi.fn(async () => null),
}));
vi.mock("@/lib/leads/work-email", () => ({
  companyDomain: vi.fn(async () => null),
  savedDomain: vi.fn(async () => null),
}));
vi.mock("@/lib/ai/deepseek", () => ({
  AiProviderError: class AiProviderError extends Error {},
  generateJson: vi.fn(),
  isDeepseekConfigured: vi.fn(),
}));
vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: vi.fn(),
  searchTavily: vi.fn(),
}));
vi.mock("@/lib/finder/service", () => ({
  lookupEmailCached: vi.fn(),
  hasDisplayableEmail: (lookup: { email: string | null; status: string }) =>
    lookup.email !== null && ["valid", "accept_all"].includes(lookup.status),
}));
vi.mock("@/lib/supabase/leads", () => ({
  getLead: vi.fn(),
  updateLead: vi.fn(),
}));
vi.mock("@/lib/supabase/companies", () => ({
  getCompany: vi.fn(),
  updateCompany: vi.fn(),
}));
vi.mock("@/lib/leads/location-service", () => ({
  findLinkedInProfileLocation: vi.fn(),
}));

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { lookupEmailCached } from "@/lib/finder/service";
import { linkedInCompanyDomain } from "@/lib/leads/employer-domain";
import { findLinkedInProfileLocation } from "@/lib/leads/location-service";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import type { TavilyResult } from "@/lib/providers/tavily-format";
import {
  getCompany,
  updateCompany,
} from "@/lib/supabase/companies";
import { getLead, updateLead } from "@/lib/supabase/leads";
import { DataError } from "@/lib/supabase/pg-errors";
import { currentUsageFeature } from "@/lib/usage/context";
import type { CompanyRow } from "@/lib/companies/types";
import type { LeadRow } from "@/lib/leads/types";

import {
  AutofillUnavailableError,
  autofillCompanies,
  autofillLeads,
} from "./service";

const LEAD_ID = "11111111-1111-4111-8111-111111111111";
const COMPANY_ID = "22222222-2222-4222-8222-222222222222";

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

const LEAD_EXTRACTION = {
  job_title: "Chief Technology Officer",
  company: "Acme Robotics",
  location: "Boston, MA",
  linkedin_url: "https://www.linkedin.com/in/jane-doe",
  company_domain: "acme.com",
};

const COMPANY_EXTRACTION = {
  website: "https://www.acme.com",
  location: "Boston, MA",
  size: "51-200",
};

function lead(overrides: Partial<LeadRow> = {}): LeadRow {
  return {
    id: LEAD_ID,
    full_name: "Jane Doe",
    email: null,
    linkedin_url: null,
    company: null,
    job_title: null,
    location: null,
    phone: null,
    priority: "low",
    created_at: "2026-11-25T12:00:00.000Z",
    bio: null,
    list_ids: [],
    sending_status: "not_enrolled",
    ...overrides,
  };
}

function company(overrides: Partial<CompanyRow> = {}): CompanyRow {
  return {
    id: COMPANY_ID,
    name: "Acme Robotics",
    website: null,
    location: null,
    industry: "Robotics",
    size: null,
    linkedin_url: null,
    created_at: "2026-11-25T12:00:00.000Z",
    bio: null,
    priority: null,
    logo_url: null,
    tags: [],
    list_ids: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  linkedinSearch.results = [];
  // Failure paths log a reason; keep the test output clean.
  vi.spyOn(console, "error").mockImplementation(() => undefined);

  vi.mocked(linkedInCompanyDomain).mockResolvedValue(null);
  vi.mocked(isTavilyConfigured).mockReturnValue(true);
  vi.mocked(isDeepseekConfigured).mockReturnValue(true);
  vi.mocked(searchTavily).mockResolvedValue({ results: RESULTS });
  vi.mocked(generateJson).mockResolvedValue(LEAD_EXTRACTION);
  vi.mocked(lookupEmailCached).mockResolvedValue({
    email: null,
    status: "unknown",
    domain: "acme.com",
  });

  vi.mocked(getLead).mockResolvedValue(lead());
  vi.mocked(updateLead).mockResolvedValue(lead());
  vi.mocked(getCompany).mockResolvedValue(company());
  vi.mocked(updateCompany).mockResolvedValue(company());
  vi.mocked(findLinkedInProfileLocation).mockResolvedValue(null);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("autofill judgment fields", () => {
  const filled = {
    job_title: "Engineering Manager",
    company: "Acme Robotics",
    location: "Boston, MA",
    email: "jane@acme.com",
    linkedin_url: "https://www.linkedin.com/in/jane-doe",
  };

  it("never sets a priority or tags, and pays nothing for a filled row", async () => {
    vi.mocked(getLead).mockResolvedValue(lead({ ...filled, priority: null }));

    await expect(autofillLeads([LEAD_ID])).resolves.toEqual([
      { id: LEAD_ID, values: {}, not_found: [] },
    ]);
    expect(updateLead).not.toHaveBeenCalled();
    expect(searchTavily).not.toHaveBeenCalled();
  });
});

describe("autofillLeads", () => {
  it("makes no provider calls when every field is already filled", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({
        job_title: "CTO",
        company: "Acme",
        location: "Boston, MA",
        email: "jane@acme.com",
        linkedin_url: "https://www.linkedin.com/in/jane-doe",
      }),
    );

    await expect(autofillLeads([LEAD_ID])).resolves.toEqual([
      { id: LEAD_ID, values: {}, not_found: [] },
    ]);

    expect(searchTavily).not.toHaveBeenCalled();
    expect(generateJson).not.toHaveBeenCalled();
    expect(lookupEmailCached).not.toHaveBeenCalled();
    expect(updateLead).not.toHaveBeenCalled();
  });

  it("returns an empty result for a lead that no longer exists", async () => {
    vi.mocked(getLead).mockResolvedValue(null);

    await expect(autofillLeads([LEAD_ID])).resolves.toEqual([
      { id: LEAD_ID, values: {}, not_found: [] },
    ]);
    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("throws before any paid call when a provider is not configured", async () => {
    vi.mocked(isTavilyConfigured).mockReturnValue(false);

    await expect(autofillLeads([LEAD_ID])).rejects.toBeInstanceOf(
      AutofillUnavailableError,
    );
    expect(searchTavily).not.toHaveBeenCalled();
    expect(generateJson).not.toHaveBeenCalled();
    expect(lookupEmailCached).not.toHaveBeenCalled();
  });

  it("marks the AI fields not found when the search fails", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({ email: "jane@acme.com", linkedin_url: null }),
    );
    vi.mocked(searchTavily).mockRejectedValue(new Error("down"));

    const [result] = await autofillLeads([LEAD_ID]);

    expect(result).toEqual({
      id: LEAD_ID,
      values: {},
      not_found: ["job_title", "company", "location", "linkedin_url"],
    });
    expect(generateJson).not.toHaveBeenCalled();
    expect(updateLead).not.toHaveBeenCalled();
  });

  it("marks the AI fields not found when the search returns nothing", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({ email: "jane@acme.com", linkedin_url: null }),
    );
    vi.mocked(searchTavily).mockResolvedValue({ results: [] });

    const [result] = await autofillLeads([LEAD_ID]);

    expect(result.not_found).toEqual([
      "job_title",
      "company",
      "location",
      "linkedin_url",
    ]);
    expect(generateJson).not.toHaveBeenCalled();
    expect(updateLead).not.toHaveBeenCalled();
  });

  it("keeps null model values as not found", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({ email: "jane@acme.com", linkedin_url: null }),
    );
    vi.mocked(generateJson).mockResolvedValue({
      job_title: null,
      company: null,
      location: null,
      linkedin_url: null,
      company_domain: null,
    });

    const [result] = await autofillLeads([LEAD_ID]);

    expect(result).toEqual({
      id: LEAD_ID,
      values: {},
      not_found: ["job_title", "company", "location", "linkedin_url"],
    });
    expect(updateLead).not.toHaveBeenCalled();
  });

  it("never overwrites an existing field", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({
        job_title: "Existing Title",
        company: "Existing Co",
        location: "New York, NY",
        email: "jane@existing.com",
        linkedin_url: null,
      }),
    );

    const [result] = await autofillLeads([LEAD_ID]);

    expect(updateLead).toHaveBeenCalledWith(LEAD_ID, {
      linkedin_url: "https://www.linkedin.com/in/jane-doe",
    });
    expect(result).toEqual({
      id: LEAD_ID,
      values: { linkedin_url: "https://www.linkedin.com/in/jane-doe" },
      not_found: [],
    });
  });

  it("prefers the LinkedIn profile location when the lead has a profile URL", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({
        job_title: "CTO",
        company: "Acme",
        email: "jane@acme.com",
        linkedin_url: "https://www.linkedin.com/in/jane-doe",
      }),
    );
    vi.mocked(findLinkedInProfileLocation).mockResolvedValue("New York, NY");

    const [result] = await autofillLeads([LEAD_ID]);

    expect(findLinkedInProfileLocation).toHaveBeenCalledWith(
      "https://www.linkedin.com/in/jane-doe",
    );
    // Location was the only missing field, so the general search adds nothing.
    expect(searchTavily).not.toHaveBeenCalled();
    expect(updateLead).toHaveBeenCalledWith(LEAD_ID, {
      location: "New York, NY",
    });
    expect(result).toEqual({
      id: LEAD_ID,
      values: { location: "New York, NY" },
      not_found: [],
    });
  });

  it("falls back to the general search when LinkedIn has no location", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({
        job_title: "CTO",
        company: "Acme",
        email: "jane@acme.com",
        linkedin_url: "https://www.linkedin.com/in/jane-doe",
      }),
    );
    vi.mocked(findLinkedInProfileLocation).mockResolvedValue(null);

    const [result] = await autofillLeads([LEAD_ID]);

    expect(searchTavily).toHaveBeenCalled();
    expect(updateLead).toHaveBeenCalledWith(LEAD_ID, {
      location: "Boston, MA",
    });
    expect(result.values).toEqual({ location: "Boston, MA" });
  });

  it("rejects an ungrounded value and saves the grounded ones", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({ email: "jane@acme.com", linkedin_url: null }),
    );
    vi.mocked(generateJson).mockResolvedValue({
      job_title: "Astronaut",
      company: "Acme Robotics",
      location: "Seattle, WA",
      linkedin_url: "https://www.linkedin.com/in/someone-else",
      company_domain: null,
    });

    const [result] = await autofillLeads([LEAD_ID]);

    expect(updateLead).toHaveBeenCalledWith(LEAD_ID, {
      company: "Acme Robotics",
    });
    expect(result).toEqual({
      id: LEAD_ID,
      values: { company: "Acme Robotics" },
      not_found: ["job_title", "location", "linkedin_url"],
    });
  });

  it("resolves a missing email through the finder and saves every field", async () => {
    // The profile link alone gives no address here, so the domains are asked.
    vi.mocked(lookupEmailCached).mockImplementation(async (input) =>
      input.domain
        ? {
            email: "jane@acme.com",
            status: "valid",
            domain: "acme.com",
          }
        : { email: null, status: "unknown", domain: null },
    );

    const [result] = await autofillLeads([LEAD_ID]);

    expect(lookupEmailCached).toHaveBeenCalledWith({
      fullName: "Jane Doe",
      domain: "acme.com",
      company: "Acme Robotics",
    });
    expect(updateLead).toHaveBeenCalledWith(LEAD_ID, {
      job_title: "Chief Technology Officer",
      company: "Acme Robotics",
      location: "Boston, MA",
      linkedin_url: "https://www.linkedin.com/in/jane-doe",
      email: "jane@acme.com",
    });
    expect(result.values).toEqual({
      job_title: "Chief Technology Officer",
      company: "Acme Robotics",
      location: "Boston, MA",
      linkedin_url: "https://www.linkedin.com/in/jane-doe",
      email: "jane@acme.com",
    });
    expect(result.not_found).toEqual([]);
  });

  it("does not call the finder without a domain or LinkedIn handle", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({
        company: "Acme Robotics",
        job_title: "CTO",
        location: "Boston, MA",
        email: null,
        linkedin_url: "https://example.com/jane",
      }),
    );
    vi.mocked(generateJson).mockResolvedValue({
      job_title: null,
      company: null,
      location: null,
      linkedin_url: null,
      company_domain: null,
    });

    const [result] = await autofillLeads([LEAD_ID]);

    expect(lookupEmailCached).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: LEAD_ID,
      values: {},
      not_found: ["email"],
    });
  });

  it("accepts only a displayable finder status", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({
        company: "Acme Robotics",
        job_title: "CTO",
        location: "Boston, MA",
        email: null,
        linkedin_url: "https://example.com/jane",
      }),
    );
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "jane@acme.com",
      status: "unknown",
      domain: "acme.com",
    });

    const [result] = await autofillLeads([LEAD_ID]);

    expect(updateLead).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: LEAD_ID,
      values: {},
      not_found: ["email"],
    });
  });

  it("retries without the email after a duplicate address", async () => {
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
    });
    vi.mocked(updateLead)
      .mockRejectedValueOnce(new DataError("duplicate_email"))
      .mockResolvedValueOnce(lead());

    const [result] = await autofillLeads([LEAD_ID]);

    expect(updateLead).toHaveBeenCalledTimes(2);
    expect(vi.mocked(updateLead).mock.calls[0][1]).toMatchObject({
      email: "jane@acme.com",
    });
    expect(vi.mocked(updateLead).mock.calls[1][1]).not.toHaveProperty("email");
    expect(result).toEqual({
      id: LEAD_ID,
      values: {
        job_title: "Chief Technology Officer",
        company: "Acme Robotics",
        location: "Boston, MA",
        linkedin_url: "https://www.linkedin.com/in/jane-doe",
      },
      not_found: ["email"],
    });
  });

  it("degrades a failed save to not found without failing the batch", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({ email: "jane@acme.com", linkedin_url: null }),
    );
    vi.mocked(updateLead).mockRejectedValue(new Error("db down"));

    const [result] = await autofillLeads([LEAD_ID]);

    expect(result).toEqual({
      id: LEAD_ID,
      values: {},
      not_found: ["job_title", "company", "location", "linkedin_url"],
    });
  });

  it("takes what the finder states about a missing field", async () => {
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "jane@newco.com",
      status: "valid",
      domain: "newco.com",
      position: "Head of Design",
      location: "Austin, Texas",
    });

    const [result] = await autofillLeads([LEAD_ID]);

    expect(result.values).toMatchObject({
      email: "jane@newco.com",
      job_title: "Head of Design",
      location: "Austin, TX",
    });
  });

  it("keeps the web's location when the finder states only United States", async () => {
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
      location: "United States",
    });

    const [result] = await autofillLeads([LEAD_ID]);

    expect(result.values).toMatchObject({ location: "Boston, MA" });
  });

  it("stores the LinkedIn location in the one format", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({
        job_title: "CTO",
        company: "Acme",
        email: "jane@acme.com",
        linkedin_url: "https://www.linkedin.com/in/jane-doe",
      }),
    );
    vi.mocked(findLinkedInProfileLocation).mockResolvedValue(
      "New York, New York, United States",
    );

    const [result] = await autofillLeads([LEAD_ID]);

    expect(updateLead).toHaveBeenCalledWith(LEAD_ID, {
      location: "New York, NY",
    });
    expect(result.values).toEqual({ location: "New York, NY" });
  });

  it("treats a location the format drops as not found", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({
        job_title: "CTO",
        company: "Acme",
        email: "jane@acme.com",
        linkedin_url: "https://www.linkedin.com/in/jane-doe",
      }),
    );
    vi.mocked(findLinkedInProfileLocation).mockResolvedValue("United States");

    const [result] = await autofillLeads([LEAD_ID]);

    expect(updateLead).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: LEAD_ID,
      values: {},
      not_found: ["location"],
    });
  });

  it("still resolves an email for a LinkedIn contact when the search fails", async () => {
    vi.mocked(linkedInCompanyDomain).mockResolvedValue("acme.com");
    vi.mocked(getLead).mockResolvedValue(
      lead({
        company: "Acme Robotics",
        job_title: "CTO",
        email: null,
        linkedin_url: "https://www.linkedin.com/in/jane-doe",
      }),
    );
    vi.mocked(searchTavily).mockRejectedValue(new Error("down"));
    // The profile link alone gives no address here, so the domains are asked.
    vi.mocked(lookupEmailCached).mockImplementation(async (input) =>
      input.domain
        ? {
            email: "jane@acme.com",
            status: "accept_all",
            domain: "acme.com",
          }
        : { email: null, status: "unknown", domain: null },
    );

    const [result] = await autofillLeads([LEAD_ID]);

    expect(generateJson).not.toHaveBeenCalled();
    expect(lookupEmailCached).toHaveBeenCalledWith({
      fullName: "Jane Doe",
      domain: "acme.com",
      company: "Acme Robotics",
    });
    expect(result).toEqual({
      id: LEAD_ID,
      values: { email: "jane@acme.com" },
      not_found: ["location"],
    });
  });

  it("does not use another company's domain when the name is shared", async () => {
    vi.mocked(linkedInCompanyDomain).mockResolvedValue("trysway.co");
    vi.mocked(getLead).mockResolvedValue(
      lead({
        full_name: "Adam Goldstein",
        company: "Sway",
        job_title: "Founder and CEO",
        location: "Berkeley, CA",
        email: null,
        linkedin_url: "https://www.linkedin.com/in/goldsteinadamm",
      }),
    );
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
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
          content: "Sway is a branded returns network based in Los Angeles, CA.",
          score: 0.5,
        },
      ],
    });
    vi.mocked(generateJson).mockResolvedValue({
      job_title: null,
      company: null,
      location: null,
      linkedin_url: null,
      company_domain: "sway.com",
    });
    // The profile link alone gives no address here, so the domains are asked.
    vi.mocked(lookupEmailCached).mockImplementation(async (input) =>
      input.domain
        ? {
            email: "adam@trysway.co",
            status: "valid",
            domain: "trysway.co",
          }
        : { email: null, status: "unknown", domain: null },
    );

    const [result] = await autofillLeads([LEAD_ID]);

    // "sway.com" is a real domain that shares the name but no result ties it
    // to Adam Goldstein, so it is dropped and the employer's LinkedIn page
    // gives the domain instead.
    expect(lookupEmailCached).toHaveBeenCalledWith({
      fullName: "Adam Goldstein",
      domain: "trysway.co",
      company: "Sway",
    });
    expect(result.values).toEqual({ email: "adam@trysway.co" });
  });

  it("uses the domain that the person's own result states", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({
        full_name: "Adam Goldstein",
        company: "Sway",
        job_title: "Founder and CEO",
        location: "Berkeley, CA",
        email: null,
      }),
    );
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
        {
          title: "Adam Goldstein - Founder & CEO at Sway",
          url: "https://www.linkedin.com/in/goldsteinadamm",
          content:
            "Adam Goldstein is the Founder and CEO of SWAY (Visit trysway.co for offsites).",
          score: 0.9,
        },
      ],
    });
    vi.mocked(generateJson).mockResolvedValue({
      job_title: null,
      company: null,
      location: null,
      linkedin_url: null,
      company_domain: "trysway.co",
    });
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "adam@trysway.co",
      status: "valid",
      domain: "trysway.co",
    });

    const [result] = await autofillLeads([LEAD_ID]);

    expect(lookupEmailCached).toHaveBeenCalledWith({
      fullName: "Adam Goldstein",
      domain: "trysway.co",
      company: "Sway",
    });
    expect(result.values).toEqual({ email: "adam@trysway.co" });
  });
});

describe("autofillCompanies", () => {
  it("stores a formatted location and grounds the website on the raw one", async () => {
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
        {
          title: "Acme Robotics",
          url: "https://www.acme.com/",
          content: "Acme Robotics is based in Toronto, Ontario, Canada.",
          score: 0.9,
        },
      ],
    });
    vi.mocked(generateJson).mockResolvedValue({
      ...COMPANY_EXTRACTION,
      location: "Toronto, Ontario, Canada",
    });

    const [result] = await autofillCompanies([COMPANY_ID]);

    expect(result.values).toMatchObject({
      website: "https://www.acme.com/",
      location: "Toronto, Canada",
    });
  });

  it("makes no provider calls when every field is already filled", async () => {
    vi.mocked(getCompany).mockResolvedValue(
      company({
        website: "https://acme.com",
        location: "Boston, MA",
        size: "51-200",
        linkedin_url: "https://www.linkedin.com/company/acme",
      }),
    );

    await expect(autofillCompanies([COMPANY_ID])).resolves.toEqual([
      { id: COMPANY_ID, values: {}, not_found: [] },
    ]);
    expect(searchTavily).not.toHaveBeenCalled();
    expect(generateJson).not.toHaveBeenCalled();
    expect(updateCompany).not.toHaveBeenCalled();
  });

  it("returns an empty result for a company that no longer exists", async () => {
    vi.mocked(getCompany).mockResolvedValue(null);

    await expect(autofillCompanies([COMPANY_ID])).resolves.toEqual([
      { id: COMPANY_ID, values: {}, not_found: [] },
    ]);
    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("throws before any paid call when a provider is not configured", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(false);

    await expect(autofillCompanies([COMPANY_ID])).rejects.toBeInstanceOf(
      AutofillUnavailableError,
    );
    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("marks every field not found when the search fails", async () => {
    vi.mocked(searchTavily).mockRejectedValue(new Error("down"));

    const [result] = await autofillCompanies([COMPANY_ID]);

    expect(result).toEqual({
      id: COMPANY_ID,
      values: {},
      not_found: ["website", "location", "size", "linkedin_url"],
    });
    expect(generateJson).not.toHaveBeenCalled();
    expect(updateCompany).not.toHaveBeenCalled();
  });

  it("saves grounded website, location, and size", async () => {
    vi.mocked(generateJson).mockResolvedValue(COMPANY_EXTRACTION);

    const [result] = await autofillCompanies([COMPANY_ID]);

    expect(updateCompany).toHaveBeenCalledWith(COMPANY_ID, {
      website: "https://www.acme.com/",
      location: "Boston, MA",
      size: "51-200",
    });
    expect(result).toEqual({
      id: COMPANY_ID,
      values: {
        website: "https://www.acme.com/",
        location: "Boston, MA",
        size: "51-200",
      },
      not_found: ["linkedin_url"],
    });
  });

  it("fills a blank LinkedIn page only from a company page search result", async () => {
    vi.mocked(getCompany).mockResolvedValue(
      company({
        website: "https://acme.com",
        location: "Boston, MA",
        size: "51-200",
      }),
    );
    linkedinSearch.results = [
      {
        title: "Jane Doe | LinkedIn",
        url: "https://www.linkedin.com/in/acme",
        content: "Jane works at Acme Robotics.",
        score: 0.9,
      },
      {
        title: "Acme Robotics | LinkedIn",
        url: "https://uk.linkedin.com/company/acme/about",
        content: "Acme Robotics. Website: https://acme.com",
        score: 0.8,
      },
    ];

    const [result] = await autofillCompanies([COMPANY_ID]);

    expect(result.values).toEqual({
      linkedin_url: "https://www.linkedin.com/company/acme",
    });
    expect(updateCompany).toHaveBeenCalledWith(COMPANY_ID, {
      linkedin_url: "https://www.linkedin.com/company/acme",
    });
  });

  it("never overwrites an existing field", async () => {
    vi.mocked(getCompany).mockResolvedValue(
      company({ location: "Boston, MA" }),
    );
    vi.mocked(generateJson).mockResolvedValue(COMPANY_EXTRACTION);

    const [result] = await autofillCompanies([COMPANY_ID]);

    expect(updateCompany).toHaveBeenCalledWith(COMPANY_ID, {
      website: "https://www.acme.com/",
      size: "51-200",
    });
    expect(result.values).toEqual({
      website: "https://www.acme.com/",
      size: "51-200",
    });
  });

  it("rejects ungrounded and directory values", async () => {
    vi.mocked(generateJson).mockResolvedValue({
      website: "https://www.yelp.com/biz/acme-robotics",
      location: "Seattle, WA",
      size: "51-500",
    });

    const [result] = await autofillCompanies([COMPANY_ID]);

    expect(updateCompany).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: COMPANY_ID,
      values: {},
      not_found: ["website", "location", "size", "linkedin_url"],
    });
  });

  it("refuses a one-word company name it cannot disambiguate", async () => {
    vi.mocked(getCompany).mockResolvedValue(company({ name: "Sway" }));
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
        {
          title: "Sway - Returns as a Service",
          url: "https://sway.com",
          content: "Sway is a branded returns network for ecommerce brands.",
          score: 0.7,
        },
      ],
    });
    vi.mocked(generateJson).mockResolvedValue({
      website: "https://sway.com",
      location: null,
      size: null,
    });

    const [result] = await autofillCompanies([COMPANY_ID]);

    expect(updateCompany).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: COMPANY_ID,
      values: {},
      not_found: ["website", "location", "size", "linkedin_url"],
    });
  });

  it("uses a known location to pick the right site for a shared name", async () => {
    vi.mocked(getCompany).mockResolvedValue(
      company({ name: "Sway", location: "Berkeley, CA" }),
    );
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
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
      ],
    });
    vi.mocked(generateJson).mockResolvedValue({
      website: "https://sway.com",
      location: null,
      size: null,
    });

    await autofillCompanies([COMPANY_ID]);

    // A domain that shares the name but not the location is refused.
    expect(updateCompany).not.toHaveBeenCalled();
  });

  it("degrades a failed save to not found without failing the batch", async () => {
    vi.mocked(generateJson).mockResolvedValue(COMPANY_EXTRACTION);
    vi.mocked(updateCompany).mockRejectedValue(new Error("db down"));

    const [result] = await autofillCompanies([COMPANY_ID]);

    expect(result).toEqual({
      id: COMPANY_ID,
      values: {},
      not_found: ["website", "location", "size", "linkedin_url"],
    });
  });
});

describe("autofill usage attribution", () => {
  const IDS = [1, 2, 3, 4, 5].map(
    (n) => `${n}0000000-0000-4000-8000-000000000000`,
  );

  /** Records the feature after a tick, so the concurrent workers interleave. */
  function probe<T>(seen: string[], value: T): () => Promise<T> {
    return async () => {
      await new Promise((resolve) => setTimeout(resolve, 1));
      seen.push(currentUsageFeature());
      return value;
    };
  }

  it("attributes every worker's lead requests to autofill", async () => {
    const seen: string[] = [];
    vi.mocked(getLead).mockImplementation(async (id) => lead({ id }));
    vi.mocked(findLinkedInProfileLocation).mockImplementation(
      probe(seen, null),
    );
    vi.mocked(searchTavily).mockImplementation(
      probe(seen, { results: RESULTS }),
    );
    vi.mocked(generateJson).mockImplementation(probe(seen, LEAD_EXTRACTION));
    vi.mocked(lookupEmailCached).mockImplementation(
      probe(seen, {
        email: null,
        status: "unknown" as const,
        domain: "acme.com",
      }),
    );

    await autofillLeads(IDS);

    expect(seen).toHaveLength(IDS.length * 4);
    expect(new Set(seen)).toEqual(new Set(["autofill"]));
    expect(currentUsageFeature()).toBe("unattributed");
  });

  it("attributes every worker's company requests to autofill", async () => {
    const seen: string[] = [];
    vi.mocked(getCompany).mockImplementation(async (id) => company({ id }));
    vi.mocked(searchTavily).mockImplementation(
      probe(seen, { results: RESULTS }),
    );
    vi.mocked(generateJson).mockImplementation(
      probe(seen, COMPANY_EXTRACTION),
    );

    await autofillCompanies(IDS);

    expect(seen).toHaveLength(IDS.length * 2);
    expect(new Set(seen)).toEqual(new Set(["autofill"]));
  });
});

// The LinkedIn-first size lookup has its own tests; here it passes through what
// the general search grounded, so these count only the pipeline's own calls.
const linkedinSearch = vi.hoisted(() => ({
  results: [] as import("@/lib/providers/tavily-format").TavilyResult[],
}));
vi.mock("@/lib/companies/size", async () => {
  const { readLinkedInCompanyUrl } = await import(
    "@/lib/companies/linkedin-size"
  );
  return {
  searchLinkedInCompany: async () => linkedinSearch.results,
  companyLinkedInUrl: (
    results: Parameters<typeof readLinkedInCompanyUrl>[0],
    name: string,
    website: string | null,
  ) =>
    readLinkedInCompanyUrl(
      results,
      name,
      website === null
        ? null
        : new URL(website).hostname.replace(/^www\./, ""),
    ),
  findCompanySize: async (input: { webSize?: string | null }) =>
    input.webSize ?? null,
  fillCompanySize: async () => {},
  };
});
