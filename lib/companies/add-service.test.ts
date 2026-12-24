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

import { addCompanyFromWebsite } from "./add-service";

const LIST_ID = "22222222-2222-4222-8222-222222222222";
const WEBSITE = "https://acme.com/";

const COMPANY: CompanyRow = {
  id: "44444444-4444-4444-8444-444444444444",
  name: "Acme",
  website: WEBSITE,
  location: "Boston, MA",
  size: "51-200",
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
      size: "51-200",
      list_id: LIST_ID,
    });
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
      size: null,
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
      size: null,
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
      size: null,
      list_id: LIST_ID,
    });
  });
});
