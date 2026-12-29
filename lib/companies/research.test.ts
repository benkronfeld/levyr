import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  findCompanyData: vi.fn(),
  findCompanyFacts: vi.fn(),
  searchWebsite: vi.fn(),
  searchTavily: vi.fn(),
  linkedInPageSize: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/finder/wondev-company", () => ({
  findCompanyData: mocks.findCompanyData,
}));
vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: () => true,
  searchTavily: mocks.searchTavily,
}));
vi.mock("./enrich", () => ({
  findCompanyFacts: mocks.findCompanyFacts,
  fullerLocation: (a: string | null, b: string | null) => a ?? b,
}));
vi.mock("./size", () => ({ linkedInPageSize: mocks.linkedInPageSize }));
vi.mock("./ensure", () => ({ searchWebsite: mocks.searchWebsite }));

import { researchCompany, statedWebsite } from "./research";

const page = "https://www.linkedin.com/company/acme";
const facts = {
  location: "Boston, Massachusetts",
  industry: "Fintech",
  size: "11-50",
  linkedin_url: page,
};
const linkedin = () =>
  researchCompany({
    name: "Acme",
    identifier: { kind: "linkedin", url: page },
  });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.findCompanyData.mockResolvedValue(null);
  mocks.findCompanyFacts.mockResolvedValue(facts);
  mocks.searchTavily.mockResolvedValue({ results: [] });
  mocks.searchWebsite.mockResolvedValue({ website: null });
});

describe("statedWebsite", () => {
  it("reads the page's website line and skips LinkedIn's own", () => {
    expect(statedWebsite("Website: https://www.acme.com/home Industry")).toBe(
      "https://acme.com",
    );
    expect(statedWebsite("Website: https://lnkd.in/abc")).toBeNull();
    expect(statedWebsite("Visit us today")).toBeNull();
  });
});

describe("researchCompany", () => {
  it("fills every column from a domain", async () => {
    const found = await researchCompany({
      name: "Acme",
      identifier: { kind: "domain", domain: "acme.com" },
      });
    expect(found).toMatchObject({
      website: "https://acme.com",
      location: "Boston, Massachusetts",
      size: "11-50",
      linkedin_url: page,
    });
  });

  it("takes the website from the finder's record of the page", async () => {
    mocks.findCompanyData.mockResolvedValue({
      domain: "acme.com",
      size: "51-200",
    });
    mocks.findCompanyFacts.mockResolvedValue({ ...facts, size: null });
    const found = await linkedin();
    expect(found).toMatchObject({ website: "https://acme.com", size: "51-200" });
    expect(mocks.searchWebsite).not.toHaveBeenCalled();
  });

  it("ignores another page's stated website", async () => {
    mocks.searchTavily.mockResolvedValue({
      results: [
        { url: `${page}-labs`, content: "Website: https://other.com" },
        { url: page, content: "Website: https://acme.io" },
      ],
    });
    expect((await linkedin()).website).toBe("https://acme.io");
  });

  it("drops a namesake's website, keeping the page given", async () => {
    mocks.searchWebsite.mockResolvedValue({ website: "https://acme.com" });
    mocks.findCompanyData.mockImplementation(async (key) =>
      "domain" in key
        ? { linkedin_url: "https://www.linkedin.com/company/acme-tools" }
        : null,
    );
    expect(await linkedin()).toMatchObject({
      website: null,
      linkedin_url: page,
    });
    expect(mocks.findCompanyFacts).not.toHaveBeenCalled();
  });
});
