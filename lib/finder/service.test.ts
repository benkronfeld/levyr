import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/supabase/found-emails", () => ({
  findFoundEmail: vi.fn(),
  getFoundEmail: vi.fn(),
  insertFoundEmail: vi.fn(),
  saveFoundEmailBio: vi.fn(),
}));
vi.mock("@/lib/supabase/leads", () => ({
  createLead: vi.fn(),
  saveLeadBio: vi.fn(),
}));
vi.mock("./provider", () => ({ emailFinderProvider: vi.fn() }));
vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: vi.fn(),
  searchTavily: vi.fn(),
}));
vi.mock("@/lib/ai/deepseek", () => ({
  isDeepseekConfigured: vi.fn(),
  generatePlainText: vi.fn(),
}));
vi.mock("@/lib/companies/site-name-service", () => ({
  fetchCompanyName: vi.fn(),
}));

import { generatePlainText, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { fetchCompanyName } from "@/lib/companies/site-name-service";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import type { FoundEmailRow } from "@/lib/supabase/found-emails";
import {
  findFoundEmail,
  getFoundEmail,
  insertFoundEmail,
  saveFoundEmailBio,
} from "@/lib/supabase/found-emails";
import { createLead, saveLeadBio } from "@/lib/supabase/leads";

import { emailFinderProvider } from "./provider";
import {
  addFinderLookupToLead,
  generateFinderBio,
  lookupEmailCached,
  searchFinder,
  toFinderLookup,
} from "./service";

const LOOKUP_ID = "11111111-1111-4111-8111-111111111111";
const LIST_ID = "22222222-2222-4222-8222-222222222222";

function row(overrides: Partial<FoundEmailRow> = {}): FoundEmailRow {
  return {
    id: LOOKUP_ID,
    full_name: "Jane Doe",
    domain: "acme.com",
    email: "jane@acme.com",
    hunter_status: "valid",
    provider: "generect",
    bio: null,
    bio_sources: null,
    bio_generated_at: null,
    looked_up_at: "2026-11-19T12:00:00.000Z",
    ...overrides,
  };
}

const find = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(emailFinderProvider).mockReturnValue({ name: "generect", find });
  vi.mocked(isTavilyConfigured).mockReturnValue(true);
  vi.mocked(isDeepseekConfigured).mockReturnValue(true);
  vi.mocked(fetchCompanyName).mockResolvedValue("Acme");
});

describe("toFinderLookup", () => {
  it("shows a valid result", () => {
    expect(toFinderLookup(row())).toMatchObject({
      email: "jane@acme.com",
      status: "valid",
      hidden: false,
    });
  });

  it("hides any status other than valid/accept_all", () => {
    expect(
      toFinderLookup(row({ hunter_status: "unknown", email: "jane@acme.com" })),
    ).toMatchObject({ email: null, status: null, hidden: true, bio: null });

    expect(
      toFinderLookup(row({ hunter_status: "webmail" })),
    ).toMatchObject({ email: null, status: null, hidden: true });
  });
});

describe("searchFinder", () => {
  it("returns a cached row without calling the provider", async () => {
    vi.mocked(findFoundEmail).mockResolvedValue(row());

    const result = await searchFinder({
      full_name: "Jane Doe",
      domain: "acme.com",
    });

    expect(result.cached).toBe(true);
    expect(result.lookup.email).toBe("jane@acme.com");
    expect(find).not.toHaveBeenCalled();
    expect(insertFoundEmail).not.toHaveBeenCalled();
  });

  it("calls the provider once on a miss and stores the answer", async () => {
    vi.mocked(findFoundEmail).mockResolvedValue(null);
    find.mockResolvedValue({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
    });
    vi.mocked(insertFoundEmail).mockResolvedValue(row());

    const result = await searchFinder({
      full_name: "Jane Doe",
      domain: "acme.com",
    });

    expect(result.cached).toBe(false);
    expect(result.lookup.persisted).toBe(true);
    expect(find).toHaveBeenCalledTimes(1);
    expect(insertFoundEmail).toHaveBeenCalledWith({
      full_name: "Jane Doe",
      domain: "acme.com",
      email: "jane@acme.com",
      hunter_status: "valid",
      provider: "generect",
    });
  });

  it("returns the paid result unsaved when the cache write fails", async () => {
    vi.mocked(findFoundEmail).mockResolvedValue(null);
    find.mockResolvedValue({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
    });
    vi.mocked(insertFoundEmail).mockRejectedValue(new Error("db down"));
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    try {
      const result = await searchFinder({
        full_name: "Jane Doe",
        domain: "acme.com",
      });

      expect(result.cached).toBe(false);
      expect(result.lookup).toMatchObject({
        id: "",
        email: "jane@acme.com",
        status: "valid",
        hidden: false,
        persisted: false,
      });
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("lookupEmailCached", () => {
  it("never answers a LinkedIn-handle lookup from the name+domain cache", async () => {
    vi.mocked(findFoundEmail).mockResolvedValue(row());
    find.mockResolvedValue({
      email: "adam@trysway.co",
      status: "valid",
      domain: "trysway.co",
    });

    const result = await lookupEmailCached({
      fullName: "Adam Goldstein",
      domain: "sway.com",
      company: "Sway",
      linkedinHandle: "goldsteinadamm",
    });

    // The cache row may belong to a namesake; the profile URL is the identity.
    expect(findFoundEmail).not.toHaveBeenCalled();
    expect(insertFoundEmail).not.toHaveBeenCalled();
    expect(find).toHaveBeenCalledWith({
      fullName: "Adam Goldstein",
      domain: "sway.com",
      company: "Sway",
      linkedinHandle: "goldsteinadamm",
    });
    expect(result.email).toBe("adam@trysway.co");
  });

  it("still caches a lookup that has no LinkedIn handle", async () => {
    vi.mocked(findFoundEmail).mockResolvedValue(null);
    find.mockResolvedValue({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
    });
    vi.mocked(insertFoundEmail).mockResolvedValue(row());

    const result = await lookupEmailCached({
      fullName: "Jane Doe",
      domain: "acme.com",
    });

    expect(findFoundEmail).toHaveBeenCalledWith("Jane Doe", "acme.com", "generect");
    expect(insertFoundEmail).toHaveBeenCalledWith({
      full_name: "Jane Doe",
      domain: "acme.com",
      email: "jane@acme.com",
      hunter_status: "valid",
      provider: "generect",
    });
    expect(result.email).toBe("jane@acme.com");
  });
});

describe("generateFinderBio", () => {
  it("returns a cached bio without any Tavily or DeepSeek call", async () => {
    vi.mocked(getFoundEmail).mockResolvedValue(
      row({ bio: "One. Two. Three.", bio_sources: ["https://example.com"] }),
    );

    const result = await generateFinderBio(LOOKUP_ID);

    expect(result).toEqual({
      bio: "One. Two. Three.",
      sources: ["https://example.com"],
    });
    expect(searchTavily).not.toHaveBeenCalled();
    expect(generatePlainText).not.toHaveBeenCalled();
  });

  it("returns null for a hidden lookup", async () => {
    vi.mocked(getFoundEmail).mockResolvedValue(
      row({ hunter_status: "unknown" }),
    );

    await expect(generateFinderBio(LOOKUP_ID)).resolves.toEqual({
      bio: null,
      sources: [],
    });
    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("degrades when Tavily fails", async () => {
    vi.mocked(getFoundEmail).mockResolvedValue(row());
    vi.mocked(searchTavily).mockRejectedValue(new Error("down"));

    await expect(generateFinderBio(LOOKUP_ID)).resolves.toEqual({
      bio: null,
      sources: [],
    });
    expect(generatePlainText).not.toHaveBeenCalled();
  });

  it("degrades when Tavily is not configured", async () => {
    vi.mocked(getFoundEmail).mockResolvedValue(row());
    vi.mocked(isTavilyConfigured).mockReturnValue(false);

    await expect(generateFinderBio(LOOKUP_ID)).resolves.toEqual({
      bio: null,
      sources: [],
    });
    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("caches a three-sentence bio grounded in the results", async () => {
    const content =
      "Jane Doe is a product designer at Acme Corporation. She previously led design at Globex. Jane studied industrial design at Rhode Island School of Design. She speaks at conferences.";

    vi.mocked(getFoundEmail).mockResolvedValue(row());
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
        {
          title: "Jane Doe at Acme",
          url: "https://example.com/jane",
          content,
          score: 0.9,
        },
      ],
    });
    vi.mocked(generatePlainText).mockResolvedValue(content);
    vi.mocked(saveFoundEmailBio).mockResolvedValue(null);

    const result = await generateFinderBio(LOOKUP_ID);

    expect(result.bio).toContain("Jane Doe is a product designer");
    expect(result.sources).toEqual(["https://example.com/jane"]);
    expect(saveFoundEmailBio).toHaveBeenCalledWith(
      LOOKUP_ID,
      result.bio,
      ["https://example.com/jane"],
    );
  });

  it("returns the generated bio when the cache write fails", async () => {
    const content =
      "Jane Doe is a product designer at Acme Corporation. She previously led design at Globex. Jane studied industrial design at Rhode Island School of Design.";
    vi.mocked(getFoundEmail).mockResolvedValue(row());
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
        {
          title: "Jane Doe at Acme",
          url: "https://example.com/jane",
          content,
          score: 0.9,
        },
      ],
    });
    vi.mocked(generatePlainText).mockResolvedValue(content);
    vi.mocked(saveFoundEmailBio).mockRejectedValue(new Error("db down"));
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);

    try {
      const result = await generateFinderBio(LOOKUP_ID);
      expect(result.bio).toContain("Jane Doe is a product designer");
      expect(result.sources).toEqual(["https://example.com/jane"]);
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it("throws a DataError when the lookup is gone", async () => {
    vi.mocked(getFoundEmail).mockResolvedValue(null);

    await expect(generateFinderBio(LOOKUP_ID)).rejects.toMatchObject({
      code: "lookup_not_found",
    });
  });
});

describe("addFinderLookupToLead", () => {
  it("creates the lead only for a displayed result", async () => {
    vi.mocked(getFoundEmail).mockResolvedValue(row());
    vi.mocked(createLead).mockResolvedValue({
      id: "lead-id",
    } as Awaited<ReturnType<typeof createLead>>);

    await addFinderLookupToLead(LOOKUP_ID, [LIST_ID]);

    expect(fetchCompanyName).toHaveBeenCalledWith("acme.com");
    expect(createLead).toHaveBeenCalledWith({
      full_name: "Jane Doe",
      email: "jane@acme.com",
      linkedin_url: null,
      company: "Acme",
      job_title: null,
      location: null,
      priority: null,
      list_ids: [LIST_ID],
    });
    expect(saveLeadBio).not.toHaveBeenCalled();
  });

  it("leaves the company empty when the site cannot be read", async () => {
    vi.mocked(getFoundEmail).mockResolvedValue(row());
    vi.mocked(fetchCompanyName).mockResolvedValue(null);
    vi.mocked(createLead).mockResolvedValue({
      id: "lead-id",
    } as Awaited<ReturnType<typeof createLead>>);

    await addFinderLookupToLead(LOOKUP_ID, [LIST_ID]);

    expect(createLead).toHaveBeenCalledWith(
      expect.objectContaining({ company: null }),
    );
  });

  it("carries a cached Finder bio onto the new lead", async () => {
    vi.mocked(getFoundEmail).mockResolvedValue(
      row({ bio: "A cached bio.", bio_sources: ["https://acme.com/jane"] }),
    );
    vi.mocked(createLead).mockResolvedValue({
      id: "lead-id",
    } as Awaited<ReturnType<typeof createLead>>);

    await addFinderLookupToLead(LOOKUP_ID, [LIST_ID]);

    expect(saveLeadBio).toHaveBeenCalledWith("lead-id", "A cached bio.", [
      "https://acme.com/jane",
    ]);
  });

  it("adds the lead to every chosen list", async () => {
    const secondListId = "33333333-3333-4333-8333-333333333333";
    vi.mocked(getFoundEmail).mockResolvedValue(row());
    vi.mocked(createLead).mockResolvedValue({
      id: "lead-id",
    } as Awaited<ReturnType<typeof createLead>>);

    await addFinderLookupToLead(LOOKUP_ID, [LIST_ID, secondListId]);

    expect(createLead).toHaveBeenCalledWith(
      expect.objectContaining({ list_ids: [LIST_ID, secondListId] }),
    );
  });

  it("refuses a hidden lookup", async () => {
    vi.mocked(getFoundEmail).mockResolvedValue(
      row({ hunter_status: "unknown" }),
    );

    await expect(
      addFinderLookupToLead(LOOKUP_ID, [LIST_ID]),
    ).rejects.toMatchObject({ code: "no_verified_email" });
    expect(createLead).not.toHaveBeenCalled();
  });

  it("refuses a missing lookup", async () => {
    vi.mocked(getFoundEmail).mockResolvedValue(null);

    await expect(
      addFinderLookupToLead(LOOKUP_ID, [LIST_ID]),
    ).rejects.toMatchObject({ code: "lookup_not_found" });
  });
});
