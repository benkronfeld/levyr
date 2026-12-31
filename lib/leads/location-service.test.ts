import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: vi.fn(),
  searchTavily: vi.fn(),
}));
vi.mock("@/lib/ai/deepseek", () => ({
  generateJson: vi.fn(),
  isDeepseekConfigured: vi.fn(),
}));

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import type { TavilyResult } from "@/lib/providers/tavily-format";

import { findLinkedInProfileLocation, findWebLocation } from "./location-service";

const PROFILE_URL = "https://www.linkedin.com/in/jane-doe";

const PROFILE_PAGE: TavilyResult = {
  title: "Jane Doe - Product Designer | AI Products",
  url: "https://www.linkedin.com/in/jane-doe",
  content:
    "Jane Doe is a Product Designer at Acme Corporation in Boston.\n" +
    "Location: New York, New York, United States",
  score: 0.5,
};

const NAMESAKE: TavilyResult = {
  title: "Jane Doe - Chief Astronaut",
  url: "https://www.linkedin.com/in/jane-doe-2",
  content: "Jane Doe is the Chief Astronaut at Initech.",
  score: 0.9,
};

const WEB_RESULTS: TavilyResult[] = [
  {
    title: "Jane Doe - Product Designer at Acme",
    url: "https://acme.com/team/jane",
    content: "Jane Doe is based in Boston, MA and works at Acme.",
    score: 0.9,
  },
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => undefined);

  vi.mocked(isTavilyConfigured).mockReturnValue(true);
  vi.mocked(isDeepseekConfigured).mockReturnValue(false);
  vi.mocked(searchTavily).mockResolvedValue({ results: [PROFILE_PAGE] });
  vi.mocked(generateJson).mockResolvedValue({
    full_name: "Jane Doe",
    company: "Acme Corporation",
    job_title: "Product Designer",
    location: "New York, NY",
    company_domain: null,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("findLinkedInProfileLocation", () => {
  it("returns null without a search when there is no usable profile URL", async () => {
    await expect(findLinkedInProfileLocation(null)).resolves.toBeNull();
    await expect(
      findLinkedInProfileLocation("https://example.com/in/jane"),
    ).resolves.toBeNull();
    await expect(
      findLinkedInProfileLocation("https://www.linkedin.com/company/acme"),
    ).resolves.toBeNull();

    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("reads the location line from the exact profile page", async () => {
    const location = await findLinkedInProfileLocation(PROFILE_URL);

    expect(searchTavily).toHaveBeenCalledWith({
      query: "jane-doe",
      includeDomains: ["linkedin.com"],
      maxResults: 10,
    });
    expect(location).toBe("New York, New York, United States");
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("prefers a grounded model location", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(true);

    const location = await findLinkedInProfileLocation(PROFILE_URL);

    expect(location).toBe("New York, NY");
  });

  it("keeps the page location when the model is ungrounded or fails", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(true);
    vi.mocked(generateJson).mockResolvedValue({
      full_name: "Jane Doe",
      company: "Acme Corporation",
      job_title: "Product Designer",
      location: "Seattle, WA",
      company_domain: null,
    });

    await expect(findLinkedInProfileLocation(PROFILE_URL)).resolves.toBe(
      "New York, New York, United States",
    );

    vi.mocked(generateJson).mockRejectedValue(new Error("401"));
    await expect(findLinkedInProfileLocation(PROFILE_URL)).resolves.toBe(
      "New York, New York, United States",
    );
  });

  it("returns null when the exact page is not in the results", async () => {
    vi.mocked(searchTavily).mockResolvedValue({ results: [NAMESAKE] });

    await expect(findLinkedInProfileLocation(PROFILE_URL)).resolves.toBeNull();
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("returns null when the search fails", async () => {
    vi.mocked(searchTavily).mockRejectedValue(new Error("down"));

    await expect(findLinkedInProfileLocation(PROFILE_URL)).resolves.toBeNull();
  });
});

describe("findWebLocation", () => {
  beforeEach(() => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(true);
    vi.mocked(searchTavily).mockResolvedValue({ results: WEB_RESULTS });
    vi.mocked(generateJson).mockResolvedValue({
      job_title: "Product Designer",
      company: "Acme",
      location: "Boston, MA",
      linkedin_url: null,
      company_domain: "acme.com",
    });
  });

  it("returns a location grounded in the search results", async () => {
    const location = await findWebLocation({
      fullName: "Jane Doe",
      company: "Acme",
      email: null,
    });

    expect(searchTavily).toHaveBeenCalledWith({
      query: '"Jane Doe" Acme',
      maxResults: 6,
    });
    expect(location).toBe("Boston, MA");
  });

  it("rejects an ungrounded location", async () => {
    vi.mocked(generateJson).mockResolvedValue({
      job_title: null,
      company: null,
      location: "Seattle, WA",
      linkedin_url: null,
      company_domain: null,
    });

    await expect(
      findWebLocation({ fullName: "Jane Doe", company: "Acme", email: null }),
    ).resolves.toBeNull();
  });

  it("makes no call when a provider is not configured", async () => {
    vi.mocked(isDeepseekConfigured).mockReturnValue(false);

    await expect(
      findWebLocation({ fullName: "Jane Doe", company: "Acme", email: null }),
    ).resolves.toBeNull();
    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("makes no call without a name", async () => {
    await expect(
      findWebLocation({ fullName: null, company: "Acme", email: null }),
    ).resolves.toBeNull();
    expect(searchTavily).not.toHaveBeenCalled();
  });
});
