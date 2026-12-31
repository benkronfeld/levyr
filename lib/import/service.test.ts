import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/leads/employer-domain", () => ({
  linkedInCompanyDomain: vi.fn(async () => null),
}));
vi.mock("@/lib/leads/work-email", () => ({
  companyDomain: vi.fn(async () => null),
  savedDomain: vi.fn(async () => null),
}));
vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: vi.fn(),
  searchTavily: vi.fn(),
}));
vi.mock("@/lib/ai/deepseek", () => ({
  AiProviderError: class AiProviderError extends Error {},
  generateJson: vi.fn(),
  isDeepseekConfigured: vi.fn(),
}));
vi.mock("@/lib/finder/service", () => ({
  lookupEmailCached: vi.fn(),
  hasDisplayableEmail: (lookup: { email: string | null; status: string }) =>
    lookup.email !== null && ["valid", "accept_all"].includes(lookup.status),
}));
vi.mock("@/lib/leads/location-service", () => ({ findWebLocation: vi.fn() }));

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { lookupEmailCached } from "@/lib/finder/service";
import { linkedInCompanyDomain } from "@/lib/leads/employer-domain";
import { findWebLocation } from "@/lib/leads/location-service";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import { ProviderError } from "@/lib/providers/http";
import type { TavilyResult } from "@/lib/providers/tavily-format";

import {
  ImportEmptyError,
  importLeadFromLinkedIn,
} from "./service";

const PROFILE_URL = "https://www.linkedin.com/in/jane-doe";

/** The pasted profile page. */
const PROFILE_PAGE: TavilyResult = {
  title: "Jane Doe - Product Designer at Acme Corporation | LinkedIn",
  url: "https://il.linkedin.com/in/jane-doe",
  content:
    "Jane Doe is a Product Designer at Acme Corporation in Boston. Acme Corporation builds design tools.",
  score: 0.4,
};

const NAMESAKE: TavilyResult = {
  title: "Jane Doe - Chief Astronaut at Initech",
  url: "https://www.linkedin.com/in/jane-doe-2",
  content: "Jane Doe is the Chief Astronaut at Initech.",
  score: 0.9,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isTavilyConfigured).mockReturnValue(true);
  vi.mocked(isDeepseekConfigured).mockReturnValue(false);
  vi.mocked(searchTavily).mockResolvedValue({ results: [NAMESAKE, PROFILE_PAGE] });
  vi.mocked(findWebLocation).mockResolvedValue(null);
  vi.mocked(linkedInCompanyDomain).mockResolvedValue("acme.com");
});

describe("importLeadFromLinkedIn", () => {
  it("rejects a non-LinkedIn URL before searching", async () => {
    await expect(
      importLeadFromLinkedIn("https://example.com/in/jane"),
    ).rejects.toMatchObject({ code: "not_linkedin_url" });
    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("rejects a company URL in the profile importer", async () => {
    await expect(
      importLeadFromLinkedIn("https://linkedin.com/company/acme"),
    ).rejects.toMatchObject({ code: "wrong_url_kind" });
    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("searches the slug on linkedin.com and imports only the pasted page", async () => {
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
      company: "Acme Corporation",
      position: "Product Designer",
    });

    const result = await importLeadFromLinkedIn(PROFILE_URL);

    expect(searchTavily).toHaveBeenCalledTimes(1);
    expect(searchTavily).toHaveBeenCalledWith({
      query: "jane-doe",
      includeDomains: ["linkedin.com"],
      maxResults: 10,
    });
    expect(result).toMatchObject({
      full_name: "Jane Doe",
      linkedin_url: PROFILE_URL,
      company: "Acme Corporation",
      email: "jane@acme.com",
      email_status: "valid",
      sources: [PROFILE_PAGE.url],
      notices: [],
    });
  });

  it("reads the location from the LinkedIn profile page", async () => {
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
        {
          ...PROFILE_PAGE,
          content:
            "Jane Doe is a Product Designer at Acme Corporation in Boston.\nLocation: New York, New York, United States",
        },
      ],
    });
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: null,
      status: "unknown",
      domain: null,
    });

    const result = await importLeadFromLinkedIn(PROFILE_URL);

    expect(result.location).toBe("New York, New York, United States");
    expect(findWebLocation).not.toHaveBeenCalled();
  });

  it("uses a grounded web search when the profile states no location", async () => {
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
      company: "Acme Corporation",
    });
    vi.mocked(findWebLocation).mockResolvedValue("Boston, MA");

    const result = await importLeadFromLinkedIn(PROFILE_URL);

    expect(findWebLocation).toHaveBeenCalledWith({
      fullName: "Jane Doe",
      company: "Acme Corporation",
      email: null,
    });
    expect(result.location).toBe("Boston, MA");
  });

  it("asks by the profile link, then at the employer's LinkedIn domain", async () => {
    vi.mocked(lookupEmailCached)
      .mockResolvedValueOnce({ email: null, status: "unknown", domain: null })
      .mockResolvedValueOnce({
        email: "jane@acme.com",
        status: "valid",
        domain: "acme.com",
      });

    const result = await importLeadFromLinkedIn(PROFILE_URL);

    expect(result.email).toBe("jane@acme.com");
    expect(linkedInCompanyDomain).toHaveBeenCalledWith("Acme Corporation");
    expect(lookupEmailCached).toHaveBeenNthCalledWith(1, {
      fullName: "Jane Doe",
      company: "Acme Corporation",
      linkedinHandle: PROFILE_URL,
    });
    expect(lookupEmailCached).toHaveBeenNthCalledWith(2, {
      fullName: "Jane Doe",
      domain: "acme.com",
      company: "Acme Corporation",
    });
  });

  it("works without DeepSeek", async () => {
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: null,
      status: "unknown",
      domain: null,
    });

    const result = await importLeadFromLinkedIn(PROFILE_URL);

    expect(generateJson).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      full_name: "Jane Doe",
      job_title: "Product Designer",
    });
  });

  it("uses the typed name when the page states none", async () => {
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
        { title: "LinkedIn", url: PROFILE_URL, content: "", score: 0.5 },
      ],
    });
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: null,
      status: "unknown",
      domain: null,
    });

    const result = await importLeadFromLinkedIn(PROFILE_URL, "Jane Doe");

    expect(result.full_name).toBe("Jane Doe");
    // With no employer there is no domain to ask at, only the profile link.
    expect(lookupEmailCached).toHaveBeenCalledTimes(1);
  });

  it("prefers the grounded model extraction when it is available", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(true);
    vi.mocked(generateJson).mockResolvedValue({
      full_name: "Jane Doe",
      company: "Acme Corporation",
      job_title: "Product Designer",
      company_domain: null,
    });
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: null,
      status: "unknown",
      domain: null,
    });

    const result = await importLeadFromLinkedIn(PROFILE_URL);

    expect(result).toMatchObject({
      full_name: "Jane Doe",
      company: "Acme Corporation",
      job_title: "Product Designer",
    });
  });

  it("falls back to the snippet when the model fails", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(true);
    vi.mocked(generateJson).mockRejectedValue(new Error("401"));
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: null,
      status: "unknown",
      domain: null,
    });

    const result = await importLeadFromLinkedIn(PROFILE_URL);

    expect(result.full_name).toBe("Jane Doe");
    expect(result.email).toBeNull();
  });

  it("keeps the employer and takes a verified catch-all address", async () => {
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "jane@acme.com",
      status: "accept_all",
      domain: "acme.com",
      company: "Acme Corporation",
      position: "Product Designer",
    });

    const result = await importLeadFromLinkedIn(PROFILE_URL);

    expect(result.company).toBe("Acme Corporation");
    expect(result.email_status).toBe("accept_all");
  });

  it("imports nothing when the pasted page is not in the results", async () => {
    vi.mocked(searchTavily).mockResolvedValue({ results: [NAMESAKE] });

    await expect(importLeadFromLinkedIn(PROFILE_URL)).rejects.toBeInstanceOf(
      ImportEmptyError,
    );
    expect(lookupEmailCached).not.toHaveBeenCalled();
  });

  it("takes the finder's record of the current role over the page's", async () => {
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "jane@newco.com",
      status: "valid",
      domain: "newco.com",
      company: "NewCo",
      position: "Head of Design",
      location: "Austin, Texas",
    });

    const result = await importLeadFromLinkedIn(PROFILE_URL);

    expect(result).toMatchObject({
      email: "jane@newco.com",
      company: "NewCo",
      job_title: "Head of Design",
      location: "Austin, Texas",
    });
    expect(lookupEmailCached).toHaveBeenCalledTimes(1);
  });

  it("still opens the form when the finder finds no email", async () => {
    vi.mocked(lookupEmailCached).mockRejectedValue(
      new ProviderError("wondev", "no_result"),
    );

    const result = await importLeadFromLinkedIn(PROFILE_URL);

    expect(result.full_name).toBe("Jane Doe");
    expect(result.email).toBeNull();
    expect(result.notices).toEqual(["email_not_found"]);
  });

  it("still opens the form when the finder fails", async () => {
    vi.mocked(lookupEmailCached).mockRejectedValue(
      new ProviderError("wondev", "unavailable"),
    );

    const result = await importLeadFromLinkedIn(PROFILE_URL);

    expect(result.email).toBeNull();
    expect(result.notices).toEqual(["email_lookup_failed"]);
  });

  it("surfaces a Tavily failure as a provider error", async () => {
    vi.mocked(searchTavily).mockRejectedValue(
      new ProviderError("tavily", "rate_limited"),
    );

    await expect(importLeadFromLinkedIn(PROFILE_URL)).rejects.toBeInstanceOf(
      ProviderError,
    );
  });
});
