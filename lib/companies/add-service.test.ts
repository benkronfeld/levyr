import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/ai/deepseek", () => ({
  generateJson: vi.fn(),
  isDeepseekConfigured: vi.fn(),
}));
vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: vi.fn(),
  searchTavily: vi.fn(),
}));
vi.mock("@/lib/supabase/companies", () => ({
  createCompany: vi.fn(),
}));

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import type { CompanyRow } from "@/lib/companies/types";
import { createCompany } from "@/lib/supabase/companies";
import { currentUsageFeature } from "@/lib/usage/context";

import { addCompanyFromWebsite } from "./add-service";

import { scheduleCompanyBio } from "@/lib/bio/schedule";

vi.mock("@/lib/bio/schedule", () => ({ scheduleCompanyBio: vi.fn(),
  scheduleCompanyLogo: vi.fn() }));

const LIST_ID = "22222222-2222-4222-8222-222222222222";
const WEBSITE = "https://acme.com/";

const COMPANY: CompanyRow = {
  id: "44444444-4444-4444-8444-444444444444",
  name: "Acme",
  website: WEBSITE,
  location: "Boston, MA",
  industry: "Software",
  size: "51-200",
  linkedin_url: null,
  logo_url: null,
  bio: null,
  created_at: "2026-12-12T12:00:00.000Z",
  tags: [],
  list_ids: [LIST_ID],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isTavilyConfigured).mockReturnValue(true);
  vi.mocked(isDeepseekConfigured).mockReturnValue(true);
  vi.mocked(createCompany).mockResolvedValue(COMPANY);
});

describe("addCompanyFromWebsite", () => {
  it("fills grounded location and size from one search", async () => {
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
        {
          title: "Acme — Company",
          url: "https://acme.com/about",
          content:
            "Acme is headquartered in Boston, MA and has 51-200 employees.",
          score: 0.9,
        },
      ],
    });
    vi.mocked(generateJson).mockResolvedValue({
      website: "acme.com",
      location: "Boston, MA",
      industry: "Software",
      size: "51-200",
    } as never);

    await addCompanyFromWebsite({
      name: "Acme",
      website: WEBSITE,
      list_id: LIST_ID,
    });

    expect(searchTavily).toHaveBeenCalledWith({
      query: '"Acme" acme.com',
      maxResults: 6,
    });
    expect(createCompany).toHaveBeenCalledWith({
      name: "Acme",
      website: WEBSITE,
      location: "Boston, MA",
      industry: "Software",
      size: "51-200",
      linkedin_url: null,
      list_id: LIST_ID,
    });
    expect(scheduleCompanyBio).toHaveBeenCalledExactlyOnceWith(COMPANY.id);
  });

  it("drops a location or size the search does not support", async () => {
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
        {
          title: "Acme",
          url: "https://acme.com",
          content: "Acme builds tools.",
          score: 0.7,
        },
      ],
    });
    vi.mocked(generateJson).mockResolvedValue({
      website: "acme.com",
      location: "Mars, MA",
      size: "10-20",
    } as never);

    await addCompanyFromWebsite({
      name: "Acme",
      website: WEBSITE,
      list_id: LIST_ID,
    });

    expect(createCompany).toHaveBeenCalledWith({
      name: "Acme",
      website: WEBSITE,
      location: null,
      industry: null,
      size: null,
      linkedin_url: null,
      list_id: LIST_ID,
    });
  });

  it("creates the company with just its name and website when enrichment is unavailable", async () => {
    vi.mocked(isTavilyConfigured).mockReturnValue(false);
    vi.mocked(isDeepseekConfigured).mockReturnValue(false);

    await addCompanyFromWebsite({
      name: "Acme",
      website: WEBSITE,
      list_id: LIST_ID,
    });

    expect(searchTavily).not.toHaveBeenCalled();
    expect(createCompany).toHaveBeenCalledWith({
      name: "Acme",
      website: WEBSITE,
      location: null,
      industry: null,
      size: null,
      linkedin_url: null,
      list_id: LIST_ID,
    });
  });

  it("degrades to the empty fields when the search fails", async () => {
    vi.mocked(searchTavily).mockRejectedValue(new Error("tavily down"));

    await addCompanyFromWebsite({
      name: "Acme",
      website: WEBSITE,
      list_id: LIST_ID,
    });

    expect(createCompany).toHaveBeenCalledWith({
      name: "Acme",
      website: WEBSITE,
      location: null,
      industry: null,
      size: null,
      linkedin_url: null,
      list_id: LIST_ID,
    });
  });
});

describe("addCompanyFromWebsite usage attribution", () => {
  it("attributes the search and the extraction to add_company", async () => {
    const seen: string[] = [];
    vi.mocked(searchTavily).mockImplementation(async () => {
      seen.push(currentUsageFeature());
      return {
        results: [
          {
            title: "Acme",
            url: "https://acme.com/about",
            content: "Acme is in Boston, MA.",
            score: 0.9,
          },
        ],
      };
    });
    vi.mocked(generateJson).mockImplementation(async () => {
      seen.push(currentUsageFeature());
      return { website: null, location: null, size: null } as never;
    });

    await addCompanyFromWebsite({
      name: "Acme",
      website: WEBSITE,
      list_id: LIST_ID,
    });

    expect(seen).toEqual(["add_company", "add_company"]);
  });
});

// The LinkedIn-first size lookup has its own tests; here it passes through what
// the general search grounded, so these count only the pipeline's own calls.
vi.mock("@/lib/companies/size", () => ({
  searchLinkedInCompany: async () => [],
  companyLinkedInUrl: () => null,
  findCompanySize: async (input: { webSize?: string | null }) =>
    input.webSize ?? null,
  fillCompanySize: async () => {},
}));
