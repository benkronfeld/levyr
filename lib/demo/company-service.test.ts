import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/deepseek", () => ({
  generateJson: vi.fn(),
  isDeepseekConfigured: () => true,
}));
vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: () => true,
  searchTavily: vi.fn(),
}));
vi.mock("@/lib/companies/from-email", () => ({ companyFromEmail: vi.fn() }));
vi.mock("@/lib/companies/logo-lookup", () => ({
  logoForSite: vi.fn(),
  lookupCompanyLogo: vi.fn(),
  clearStoredLogo: vi.fn(),
}));
vi.mock("./budget", () => ({
  reserveBudget: vi.fn(),
  settleBudget: vi.fn(),
  takeSearch: vi.fn(),
}));

import { companyFromEmail } from "@/lib/companies/from-email";
import { logoForSite } from "@/lib/companies/logo-lookup";

import { reserveBudget, takeSearch } from "./budget";
import { findDemoCompany, type DemoCompanyInput } from "./company-service";

const INPUT: DemoCompanyInput = {
  inviteId: "v",
  name: null,
  email: null,
  job_title: null,
  location: null,
  logoOnly: false,
  ownWebsite: false,
  website: null,
  existingTags: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(reserveBudget).mockResolvedValue({ status: "ok", charge_id: "c" });
  vi.mocked(takeSearch).mockResolvedValue("exhausted");
});

describe("a visitor with no searches left", () => {
  it("gets no site fetched from an email address", async () => {
    await expect(
      findDemoCompany({ ...INPUT, email: "a@acme.com" }),
    ).rejects.toMatchObject({ code: "demo_search_exhausted" });
    expect(companyFromEmail).not.toHaveBeenCalled();
  });

  it("gets no logo fetched from a website", async () => {
    await expect(
      findDemoCompany({
        ...INPUT,
        name: "Acme",
        website: "acme.com",
        logoOnly: true,
      }),
    ).rejects.toMatchObject({ code: "demo_search_exhausted" });
    expect(logoForSite).not.toHaveBeenCalled();
  });
});
