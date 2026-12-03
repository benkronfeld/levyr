import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/leads", () => ({
  getLead: vi.fn(),
  saveLeadBio: vi.fn(),
}));
vi.mock("@/lib/supabase/companies", () => ({
  getCompany: vi.fn(),
  saveCompanyBio: vi.fn(),
}));
vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: vi.fn(),
  searchTavily: vi.fn(),
}));
vi.mock("@/lib/ai/deepseek", () => ({
  isDeepseekConfigured: vi.fn(),
  generatePlainText: vi.fn(),
}));

import { generatePlainText, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import { getCompany, saveCompanyBio } from "@/lib/supabase/companies";
import { getLead, saveLeadBio } from "@/lib/supabase/leads";
import type { CompanyRow } from "@/lib/companies/types";
import type { LeadRow } from "@/lib/leads/types";

import {
  emailDomain,
  generateCompanyBio,
  generateLeadBio,
  websiteDomain,
} from "./service";

const LEAD_ID = "11111111-1111-4111-8111-111111111111";
const COMPANY_ID = "22222222-2222-4222-8222-222222222222";

const PERSON_SENTENCES =
  "Jane Doe is the founder of Acme Robotics. Acme Robotics builds warehouse automation for manufacturers. She previously led engineering at Northwind Systems.";

/** The same facts in a different order, so a regenerate is distinguishable. */
const FRESH_SENTENCES =
  "Acme Robotics builds warehouse automation for manufacturers. Jane Doe is the founder of Acme Robotics. She previously led engineering at Northwind Systems.";

const RESULTS = [
  {
    title: "Jane Doe — Acme Robotics",
    url: "https://acme.com/jane",
    content: PERSON_SENTENCES,
    score: 0.9,
  },
];

function lead(overrides: Partial<LeadRow> = {}): LeadRow {
  return {
    id: LEAD_ID,
    full_name: "Jane Doe",
    email: "jane@acme.com",
    linkedin_url: null,
    company: "Acme Robotics",
    job_title: "Founder",
    location: null,
    priority: null,
    created_at: "2026-11-23T12:00:00.000Z",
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
    website: "https://www.acme.com/about",
    location: "Boston, MA",
    size: "10-50",
    created_at: "2026-11-23T12:00:00.000Z",
    bio: null,
    logo_url: null,
    tags: [],
    list_ids: [],
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  // Failure paths log a reason; keep the test output clean.
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.mocked(isTavilyConfigured).mockReturnValue(true);
  vi.mocked(isDeepseekConfigured).mockReturnValue(true);
  vi.mocked(searchTavily).mockResolvedValue({ results: RESULTS });
  vi.mocked(generatePlainText).mockResolvedValue(PERSON_SENTENCES);
  vi.mocked(saveLeadBio).mockResolvedValue(true);
  vi.mocked(saveCompanyBio).mockResolvedValue(true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("context helpers", () => {
  it("reads an email domain", () => {
    expect(emailDomain("jane@acme.com")).toBe("acme.com");
    expect(emailDomain("jane@ACME.com")).toBe("acme.com");
    expect(emailDomain("no-at-sign")).toBeNull();
    expect(emailDomain(null)).toBeNull();
  });

  it("reads a website host without www", () => {
    expect(websiteDomain("https://www.acme.com/about")).toBe("acme.com");
    expect(websiteDomain("acme.com")).toBe("acme.com");
    expect(websiteDomain(null)).toBeNull();
    expect(websiteDomain("   ")).toBeNull();
  });
});

describe("generateLeadBio", () => {
  it("returns the cached bio without calling a provider", async () => {
    vi.mocked(getLead).mockResolvedValue(lead({ bio: "Cached bio." }));

    await expect(generateLeadBio(LEAD_ID)).resolves.toEqual({
      bio: "Cached bio.",
      sources: [],
      reason: null,
    });
    expect(searchTavily).not.toHaveBeenCalled();
    expect(generatePlainText).not.toHaveBeenCalled();
  });

  it("regenerates a stored bio when asked", async () => {
    vi.mocked(getLead).mockResolvedValue(lead({ bio: "Cached bio." }));
    vi.mocked(generatePlainText).mockResolvedValue(FRESH_SENTENCES);

    await expect(
      generateLeadBio(LEAD_ID, { regenerate: true }),
    ).resolves.toEqual({
      bio: FRESH_SENTENCES,
      sources: ["https://acme.com/jane"],
      reason: null,
    });
    expect(searchTavily).toHaveBeenCalledOnce();
    expect(saveLeadBio).toHaveBeenCalledWith(LEAD_ID, FRESH_SENTENCES, [
      "https://acme.com/jane",
    ]);
  });

  it("leaves a stored bio in place when a regeneration fails", async () => {
    vi.mocked(getLead).mockResolvedValue(lead({ bio: "Cached bio." }));
    vi.mocked(searchTavily).mockRejectedValue(new Error("down"));

    await expect(
      generateLeadBio(LEAD_ID, { regenerate: true }),
    ).resolves.toEqual({
      bio: null,
      sources: [],
      reason: "search_failed",
    });
    expect(saveLeadBio).not.toHaveBeenCalled();
  });

  it("searches with the company, generates, and caches the bio", async () => {
    vi.mocked(getLead).mockResolvedValue(lead());

    const result = await generateLeadBio(LEAD_ID);

    expect(result.bio).toBe(PERSON_SENTENCES);
    expect(searchTavily).toHaveBeenCalledWith({
      query: '"Jane Doe" Acme Robotics',
      maxResults: 5,
    });
    expect(generatePlainText).toHaveBeenCalledOnce();
    expect(saveLeadBio).toHaveBeenCalledWith(LEAD_ID, PERSON_SENTENCES, [
      "https://acme.com/jane",
    ]);
  });

  it("falls back to a non-personal email domain when no company is known", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({ company: null, email: "jane@acme.com" }),
    );

    await generateLeadBio(LEAD_ID);

    expect(searchTavily).toHaveBeenCalledWith({
      query: '"Jane Doe" acme.com',
      maxResults: 5,
    });
  });

  it("ignores a personal email domain", async () => {
    vi.mocked(getLead).mockResolvedValue(
      lead({ company: null, email: "jane@gmail.com" }),
    );

    await generateLeadBio(LEAD_ID);

    expect(searchTavily).toHaveBeenCalledWith({
      query: '"Jane Doe"',
      maxResults: 5,
    });
  });

  it("returns the bio even when the cache write fails", async () => {
    vi.mocked(getLead).mockResolvedValue(lead());
    vi.mocked(saveLeadBio).mockRejectedValue(new Error("db down"));
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    try {
      await expect(generateLeadBio(LEAD_ID)).resolves.toMatchObject({
        bio: PERSON_SENTENCES,
      });
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("returns null and does not save when the provider fails", async () => {
    vi.mocked(getLead).mockResolvedValue(lead());
    vi.mocked(searchTavily).mockRejectedValue(new Error("down"));

    await expect(generateLeadBio(LEAD_ID)).resolves.toEqual({
      bio: null,
      sources: [],
      reason: "search_failed",
    });
    expect(saveLeadBio).not.toHaveBeenCalled();
  });

  it("reports empty search results", async () => {
    vi.mocked(getLead).mockResolvedValue(lead());
    vi.mocked(searchTavily).mockResolvedValue({ results: [] });

    await expect(generateLeadBio(LEAD_ID)).resolves.toEqual({
      bio: null,
      sources: [],
      reason: "empty_results",
    });
    expect(generatePlainText).not.toHaveBeenCalled();
  });

  it("reports a model failure", async () => {
    vi.mocked(getLead).mockResolvedValue(lead());
    vi.mocked(generatePlainText).mockRejectedValue(new Error("down"));

    await expect(generateLeadBio(LEAD_ID)).resolves.toEqual({
      bio: null,
      sources: [],
      reason: "model_failed",
    });
    expect(saveLeadBio).not.toHaveBeenCalled();
  });

  it("reports an ungrounded answer", async () => {
    vi.mocked(getLead).mockResolvedValue(lead());
    vi.mocked(generatePlainText).mockResolvedValue(
      "Completely unrelated text. Another unrelated statement. A third unrelated line.",
    );

    await expect(generateLeadBio(LEAD_ID)).resolves.toEqual({
      bio: null,
      sources: [],
      reason: "ungrounded",
    });
    expect(saveLeadBio).not.toHaveBeenCalled();
  });

  it("returns null when the providers are not configured", async () => {
    vi.mocked(getLead).mockResolvedValue(lead());
    vi.mocked(isTavilyConfigured).mockReturnValue(false);

    await expect(generateLeadBio(LEAD_ID)).resolves.toMatchObject({
      bio: null,
      reason: "not_configured",
    });
    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("throws when the lead no longer exists", async () => {
    vi.mocked(getLead).mockResolvedValue(null);

    await expect(generateLeadBio(LEAD_ID)).rejects.toMatchObject({
      code: "lead_not_found",
    });
  });
});

describe("generateCompanyBio", () => {
  it("searches with the website host and caches the company bio", async () => {
    vi.mocked(getCompany).mockResolvedValue(company());

    const result = await generateCompanyBio(COMPANY_ID);

    expect(result.bio).toBe(PERSON_SENTENCES);
    expect(searchTavily).toHaveBeenCalledWith({
      query: '"Acme Robotics" acme.com',
      maxResults: 5,
    });
    expect(saveCompanyBio).toHaveBeenCalledWith(
      COMPANY_ID,
      PERSON_SENTENCES,
      ["https://acme.com/jane"],
    );
  });

  it("returns a cached company bio without a provider call", async () => {
    vi.mocked(getCompany).mockResolvedValue(
      company({ bio: "Cached company bio." }),
    );

    await expect(generateCompanyBio(COMPANY_ID)).resolves.toEqual({
      bio: "Cached company bio.",
      sources: [],
      reason: null,
    });
    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("regenerates a stored company bio when asked", async () => {
    vi.mocked(getCompany).mockResolvedValue(
      company({ bio: "Cached company bio." }),
    );
    vi.mocked(generatePlainText).mockResolvedValue(FRESH_SENTENCES);

    await expect(
      generateCompanyBio(COMPANY_ID, { regenerate: true }),
    ).resolves.toMatchObject({ bio: FRESH_SENTENCES });
    expect(searchTavily).toHaveBeenCalledOnce();
    expect(saveCompanyBio).toHaveBeenCalledOnce();
  });

  it("returns the bio even when the cache write fails", async () => {
    vi.mocked(getCompany).mockResolvedValue(company());
    vi.mocked(saveCompanyBio).mockRejectedValue(new Error("db down"));
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    try {
      await expect(generateCompanyBio(COMPANY_ID)).resolves.toMatchObject({
        bio: PERSON_SENTENCES,
      });
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("throws when the company no longer exists", async () => {
    vi.mocked(getCompany).mockResolvedValue(null);

    await expect(generateCompanyBio(COMPANY_ID)).rejects.toMatchObject({
      code: "company_not_found",
    });
  });
});
