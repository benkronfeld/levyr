import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/leads/employer-domain", () => ({
  linkedInCompanyDomain: vi.fn(async () => null),
}));
vi.mock("@/lib/leads/work-email", () => ({
  companyDomain: vi.fn(async () => null),
  savedDomain: vi.fn(async () => null),
  workEmail: vi.fn(async () => null),
}));
vi.mock("@/lib/ai/deepseek", () => ({
  generateJson: vi.fn(),
  isDeepseekConfigured: vi.fn(),
}));
vi.mock("@/lib/companies/site-name-service", () => ({
  fetchCompanyName: vi.fn(),
}));
vi.mock("@/lib/finder/service", () => ({
  lookupEmailCached: vi.fn(),
  hasDisplayableEmail: (lookup: {
    email: string | null;
    status: string;
  }): boolean =>
    (lookup.status === "valid" || lookup.status === "accept_all") &&
    lookup.email !== null,
}));
vi.mock("@/lib/import/service", () => {
  class MockImportEmptyError extends Error {
    constructor(message = "No public details were found for that LinkedIn page.") {
      super(message);
      this.name = "ImportEmptyError";
    }
  }
  return {
    importLeadFromLinkedIn: vi.fn(),
    ImportEmptyError: MockImportEmptyError,
  };
});
vi.mock("@/lib/providers/tavily", () => ({
  isTavilyConfigured: vi.fn(),
  searchTavily: vi.fn(),
}));
vi.mock("@/lib/supabase/leads", () => ({
  createLead: vi.fn(),
  saveLeadBio: vi.fn(),
}));

import { generateJson, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { fetchCompanyName } from "@/lib/companies/site-name-service";
import { lookupEmailCached } from "@/lib/finder/service";
import { linkedInCompanyDomain } from "@/lib/leads/employer-domain";
import { importLeadFromLinkedIn, ImportEmptyError } from "@/lib/import/service";
import { isTavilyConfigured, searchTavily } from "@/lib/providers/tavily";
import type { TavilyResult } from "@/lib/providers/tavily-format";
import type { LeadRow } from "@/lib/leads/types";
import { createLead } from "@/lib/supabase/leads";
import { currentUsageFeature } from "@/lib/usage/context";

import { addLeadFromIdentifier } from "./add-service";

import { writePersonBio } from "@/lib/bio/service";
import { prepareCompany } from "@/lib/companies/ensure";

vi.mock("@/lib/bio/service", () => ({
  writePersonBio: vi.fn(async () => ({ bio: null, sources: [] })),
  employerDomain: () => null,
}));
vi.mock("@/lib/companies/ensure", () => ({ prepareCompany: vi.fn() }));

const LIST_ID = "22222222-2222-4222-8222-222222222222";
const LINKEDIN_URL = "https://www.linkedin.com/in/janedoe";

const LEAD: LeadRow = {
  id: "33333333-3333-4333-8333-333333333333",
  full_name: "Jane Doe",
  email: "jane@acme.com",
  linkedin_url: LINKEDIN_URL,
  company: "Acme",
  job_title: "Software Engineer",
  location: "Boston, MA",
  phone: null,
  priority: null,
  created_at: "2026-12-12T12:00:00.000Z",
  bio: null,
  list_ids: [LIST_ID],
  sending_status: "not_enrolled",
};

const PROFILE_RESULT: TavilyResult = {
  title: "Jane Doe - Software Engineer at Acme",
  url: LINKEDIN_URL,
  content:
    "Jane Doe is a Software Engineer at Acme in Boston, MA. Acme builds tools.",
  score: 0.9,
};

function extraction(overrides: Record<string, string | null> = {}) {
  return {
    job_title: "Software Engineer",
    company: "Acme",
    location: "Boston, MA",
    linkedin_url: LINKEDIN_URL,
    company_domain: "acme.com",
    ...overrides,
  };
}

function importResult(overrides: Record<string, unknown> = {}) {
  return {
    full_name: "Jane Doe",
    linkedin_url: LINKEDIN_URL,
    company: "Acme",
    job_title: "Software Engineer",
    location: "Boston, MA",
    email: "jane@acme.com",
    email_status: "valid",
    sources: [LINKEDIN_URL],
    notices: [],
    ...overrides,
  } as Awaited<ReturnType<typeof importLeadFromLinkedIn>>;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(linkedInCompanyDomain).mockResolvedValue("acme.com");
  vi.mocked(isTavilyConfigured).mockReturnValue(true);
  vi.mocked(isDeepseekConfigured).mockReturnValue(true);
  vi.mocked(fetchCompanyName).mockResolvedValue("Acme");
  vi.mocked(createLead).mockResolvedValue(LEAD);
  vi.mocked(lookupEmailCached).mockResolvedValue({
    email: null,
    status: "unknown",
    domain: "acme.com",
    position: null,
    company: null,
  });
});

describe("addLeadFromIdentifier", () => {
  it("fills a domain add from the web, refines it from the found profile, and uses the finder email", async () => {
    vi.mocked(searchTavily).mockResolvedValue({ results: [PROFILE_RESULT] });
    vi.mocked(generateJson).mockResolvedValue(extraction() as never);
    vi.mocked(importLeadFromLinkedIn).mockResolvedValue(
      importResult({ job_title: "Staff Software Engineer" }),
    );

    await addLeadFromIdentifier({
      full_name: "Jane Doe",
      identifier: { kind: "domain", domain: "acme.com" },
      list_ids: [LIST_ID],
    });

    expect(fetchCompanyName).toHaveBeenCalledWith("acme.com");
    expect(searchTavily).toHaveBeenCalledWith({
      query: '"Jane Doe" acme.com',
      maxResults: 6,
    });
    expect(importLeadFromLinkedIn).toHaveBeenCalledWith(
      LINKEDIN_URL,
      "Jane Doe",
      // The domain had no address, so the profile is asked for one.
      { email: true },
    );
    expect(lookupEmailCached).toHaveBeenCalledOnce();
    expect(createLead).toHaveBeenCalledWith({
      full_name: "Jane Doe",
      email: "jane@acme.com",
      linkedin_url: LINKEDIN_URL,
      company: "Acme",
      job_title: "Staff Software Engineer",
      location: "Boston, MA",
      phone: null,
      priority: expect.toBeOneOf([null, "low", "medium", "high"]),
      list_ids: [LIST_ID],
    });
    expect(writePersonBio).toHaveBeenCalledExactlyOnceWith({
      fullName: "Jane Doe",
      company: "Acme",
      domain: "acme.com",
    });
  });

  it("builds the company before the contact is saved", async () => {
    vi.mocked(searchTavily).mockResolvedValue({ results: [PROFILE_RESULT] });
    vi.mocked(generateJson).mockResolvedValue(extraction() as never);
    vi.mocked(importLeadFromLinkedIn).mockRejectedValue(new Error("no page"));

    await addLeadFromIdentifier({
      full_name: "Jane Doe",
      identifier: { kind: "domain", domain: "acme.com" },
      list_ids: ["5f1f1f1f-1111-4111-8111-111111111111"],
    });

    expect(prepareCompany).toHaveBeenCalledWith(
      "Acme",
      expect.anything(),
      expect.any(Number),
    );
    expect(vi.mocked(prepareCompany).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(createLead).mock.invocationCallOrder[0],
    );
  });

  it("uses the finder by name and domain when no profile is found", async () => {
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
        {
          ...PROFILE_RESULT,
          url: "https://acme.com/team",
          content: "Jane Doe is a Software Engineer at Acme in Boston.",
        },
      ],
    });
    vi.mocked(generateJson).mockResolvedValue(
      extraction({ linkedin_url: null }) as never,
    );
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
      position: null,
      company: null,
    });

    await addLeadFromIdentifier({
      full_name: "Jane Doe",
      identifier: { kind: "domain", domain: "acme.com" },
      list_ids: [LIST_ID],
    });

    expect(importLeadFromLinkedIn).not.toHaveBeenCalled();
    expect(lookupEmailCached).toHaveBeenCalledWith({
      fullName: "Jane Doe",
      domain: "acme.com",
      company: null,
      linkedinHandle: null,
    });
    expect(createLead).toHaveBeenCalledWith(
      expect.objectContaining({
        full_name: "Jane Doe",
        email: "jane@acme.com",
        linkedin_url: null,
        company: "Acme",
        job_title: "Software Engineer",
        location: "Boston, MA",
      }),
    );
  });

  describe("stores a generated location in the one format", () => {
    const add = () =>
      addLeadFromIdentifier({
        full_name: "Jane Doe",
        identifier: { kind: "domain", domain: "acme.com" },
        list_ids: [LIST_ID],
      });
    const teamPage = (content: string): TavilyResult => ({
      title: "Jane Doe",
      url: "https://acme.com/team",
      content,
      score: 0.8,
    });
    const saved = (location: string) =>
      expect(createLead).toHaveBeenCalledWith(
        expect.objectContaining({ location }),
      );

    it("from the profile page", async () => {
      vi.mocked(importLeadFromLinkedIn).mockResolvedValue(
        importResult({ location: "Toronto, Ontario, Canada" }),
      );

      await addLeadFromIdentifier({
        full_name: "Jane Doe",
        identifier: { kind: "linkedin", url: LINKEDIN_URL },
        list_ids: [LIST_ID],
      });

      saved("Toronto, Canada");
    });

    it("from the finder's answer", async () => {
      vi.mocked(isTavilyConfigured).mockReturnValue(false);
      vi.mocked(lookupEmailCached).mockResolvedValue({
        email: "jane@acme.com",
        status: "valid",
        domain: "acme.com",
        position: null,
        company: null,
        location: "Boston, Massachusetts, United States",
      });

      await add();

      saved("Boston, MA");
    });

    it("from a web search, grounded on the source's own words", async () => {
      vi.mocked(searchTavily).mockResolvedValue({
        results: [
          teamPage(
            "Jane Doe is a Software Engineer at Acme in New York, New York, United States.",
          ),
        ],
      });
      vi.mocked(generateJson).mockResolvedValue(
        extraction({
          location: "New York, New York, United States",
          linkedin_url: null,
        }) as never,
      );

      await add();

      saved("New York, NY");
    });
  });

  it("drops values the search results do not support", async () => {
    vi.mocked(searchTavily).mockResolvedValue({
      results: [
        {
          title: "Jane Doe",
          url: "https://acme.com/team",
          content: "Jane Doe works at Acme in Boston.",
          score: 0.8,
        },
      ],
    });
    vi.mocked(generateJson).mockResolvedValue(
      extraction({
        job_title: "Chief Wizard",
        company: "OtherCorp",
        location: "Mars, MA",
        linkedin_url: null,
      }) as never,
    );

    await addLeadFromIdentifier({
      full_name: "Jane Doe",
      identifier: { kind: "domain", domain: "acme.com" },
      list_ids: [LIST_ID],
    });

    expect(createLead).toHaveBeenCalledWith(
      expect.objectContaining({
        company: "Acme",
        job_title: null,
        location: null,
      }),
    );
  });

  it("still creates the lead when every enrichment provider fails", async () => {
    vi.mocked(isTavilyConfigured).mockReturnValue(false);
    vi.mocked(isDeepseekConfigured).mockReturnValue(false);
    vi.mocked(fetchCompanyName).mockResolvedValue(null);
    vi.mocked(lookupEmailCached).mockRejectedValue(new Error("rate limited"));

    await addLeadFromIdentifier({
      full_name: "Jane Doe",
      identifier: { kind: "domain", domain: "acme.com" },
      list_ids: [LIST_ID],
    });

    expect(searchTavily).not.toHaveBeenCalled();
    expect(createLead).toHaveBeenCalledWith({
      full_name: "Jane Doe",
      email: null,
      linkedin_url: null,
      // The domain still names the company.
      company: "Acme",
      job_title: null,
      location: null,
      phone: null,
      priority: expect.toBeOneOf([null, "low", "medium", "high"]),
      list_ids: [LIST_ID],
    });
  });

  it("drops a finder address the create schema rejects", async () => {
    vi.mocked(isTavilyConfigured).mockReturnValue(false);
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "not-an-email",
      status: "valid",
      domain: "acme.com",
      position: null,
      company: null,
    });

    await addLeadFromIdentifier({
      full_name: "Jane Doe",
      identifier: { kind: "domain", domain: "acme.com" },
      list_ids: [LIST_ID],
    });

    expect(createLead).toHaveBeenCalledWith(
      expect.objectContaining({ email: null }),
    );
  });

  it("imports a LinkedIn identifier directly without a web search", async () => {
    vi.mocked(importLeadFromLinkedIn).mockResolvedValue(importResult());

    await addLeadFromIdentifier({
      full_name: "Jane Doe",
      identifier: { kind: "linkedin", url: LINKEDIN_URL },
      list_ids: [LIST_ID],
    });

    expect(importLeadFromLinkedIn).toHaveBeenCalledWith(
      LINKEDIN_URL,
      "Jane Doe",
      {},
    );
    expect(searchTavily).not.toHaveBeenCalled();
    expect(fetchCompanyName).not.toHaveBeenCalled();
    expect(lookupEmailCached).not.toHaveBeenCalled();
    expect(createLead).toHaveBeenCalledWith({
      full_name: "Jane Doe",
      email: "jane@acme.com",
      linkedin_url: LINKEDIN_URL,
      company: "Acme",
      job_title: "Software Engineer",
      location: "Boston, MA",
      phone: null,
      priority: expect.toBeOneOf([null, "low", "medium", "high"]),
      list_ids: [LIST_ID],
    });
  });

  it("recovers a LinkedIn add when the exact page is not indexed by slug", async () => {
    vi.mocked(importLeadFromLinkedIn).mockRejectedValue(new ImportEmptyError());
    vi.mocked(searchTavily).mockResolvedValue({ results: [PROFILE_RESULT] });
    vi.mocked(generateJson).mockResolvedValue(extraction() as never);
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
      position: null,
      company: null,
    });

    await addLeadFromIdentifier({
      full_name: "Jane Doe",
      identifier: { kind: "linkedin", url: LINKEDIN_URL },
      list_ids: [LIST_ID],
    });

    expect(searchTavily).toHaveBeenCalledWith({
      query: '"Jane Doe" linkedin profile',
      maxResults: 10,
    });
    expect(createLead).toHaveBeenCalledWith({
      full_name: "Jane Doe",
      email: "jane@acme.com",
      linkedin_url: LINKEDIN_URL,
      company: "Acme",
      job_title: "Software Engineer",
      location: "Boston, MA",
      phone: null,
      priority: expect.toBeOneOf([null, "low", "medium", "high"]),
      list_ids: [LIST_ID],
    });
  });

  it("fills a sparse recovered profile's title and city from a general search", async () => {
    const sparseProfile: TavilyResult = {
      title: "Jane Doe - Acme | LinkedIn",
      url: LINKEDIN_URL,
      content:
        "# Sign in to view Jane's full profile\nJane can introduce you to people at Acme.",
      score: 0.9,
    };
    const general: TavilyResult = {
      title: "Jane Doe - Co-Founder at Acme",
      url: "https://acme.com/team",
      content: "Jane Doe is the Co-Founder at Acme in Boston, MA.",
      score: 0.8,
    };

    vi.mocked(importLeadFromLinkedIn).mockRejectedValue(new ImportEmptyError());
    vi.mocked(searchTavily)
      .mockResolvedValueOnce({ results: [sparseProfile] })
      .mockResolvedValueOnce({ results: [general] });
    vi.mocked(generateJson)
      .mockResolvedValueOnce(
        extraction({
          job_title: null,
          location: null,
          linkedin_url: null,
          company_domain: "acme.com",
        }) as never,
      )
      .mockResolvedValueOnce(
        extraction({
          job_title: "Co-Founder",
          location: "Boston, MA",
          linkedin_url: null,
          company_domain: null,
        }) as never,
      );
    vi.mocked(lookupEmailCached).mockResolvedValue({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
      position: null,
      company: null,
    });

    await addLeadFromIdentifier({
      full_name: "Jane Doe",
      identifier: { kind: "linkedin", url: LINKEDIN_URL },
      list_ids: [LIST_ID],
    });

    expect(createLead).toHaveBeenCalledWith(
      expect.objectContaining({
        full_name: "Jane Doe",
        email: "jane@acme.com",
        linkedin_url: LINKEDIN_URL,
        company: "Acme",
        job_title: "Co-Founder",
        location: "Boston, MA",
      }),
    );
  });

  it("keeps the import error when the page is not indexed and no email is found", async () => {
    vi.mocked(importLeadFromLinkedIn).mockRejectedValue(new ImportEmptyError());
    vi.mocked(searchTavily).mockResolvedValue({ results: [] });

    await expect(
      addLeadFromIdentifier({
        full_name: "Jane Doe",
        identifier: { kind: "linkedin", url: LINKEDIN_URL },
        list_ids: [LIST_ID],
      }),
    ).rejects.toBeInstanceOf(ImportEmptyError);

    expect(createLead).not.toHaveBeenCalled();
  });
});

describe("addLeadFromIdentifier usage attribution", () => {
  it.each([
    ["add_lead", { kind: "domain", domain: "acme.com" }],
    ["linkedin_import", { kind: "linkedin", url: LINKEDIN_URL }],
  ] as const)(
    "attributes every provider call to %s",
    async (feature, identifier) => {
      const seen: string[] = [];
      const see = <T>(value: T) => {
        return async () => {
          seen.push(currentUsageFeature());
          return value;
        };
      };
      vi.mocked(fetchCompanyName).mockImplementation(see("Acme"));
      vi.mocked(searchTavily).mockImplementation(
        see({ results: [PROFILE_RESULT] }),
      );
      vi.mocked(generateJson).mockImplementation(see(extraction() as never));
      // An empty import runs the recovery path on a LinkedIn add.
      vi.mocked(importLeadFromLinkedIn).mockImplementation(async () => {
        seen.push(currentUsageFeature());
        throw new ImportEmptyError();
      });
      vi.mocked(lookupEmailCached).mockImplementation(
        see({ email: null, status: "unknown" as const, domain: "acme.com" }),
      );

      await addLeadFromIdentifier({
        full_name: "Jane Doe",
        identifier,
        list_ids: [LIST_ID],
      });

      expect(searchTavily).toHaveBeenCalled();
      expect(generateJson).toHaveBeenCalled();
      expect(lookupEmailCached).toHaveBeenCalled();
      expect(new Set(seen)).toEqual(new Set([feature]));
      expect(currentUsageFeature()).toBe("unattributed");
    },
  );
});

describe("addLeadFromIdentifier with typed values", () => {
  it("saves a fully typed contact without waiting for the bio", async () => {
    vi.mocked(searchTavily).mockReturnValue(new Promise(() => {}));

    await addLeadFromIdentifier({
      full_name: "Jane Doe",
      identifier: {
        kind: "linkedin",
        url: "https://www.linkedin.com/in/jane-doe",
      },
      list_ids: [LIST_ID],
      typed: {
        email: "typed@acme.com",
        company: "Acme",
        job_title: "Founder",
        location: "Austin, TX",
      },
    });

    expect(createLead).toHaveBeenCalled();
    expect(lookupEmailCached).not.toHaveBeenCalled();
  });

  it("keeps what was typed over what research finds", async () => {
    vi.mocked(searchTavily).mockResolvedValue({ results: [PROFILE_RESULT] });
    vi.mocked(generateJson).mockResolvedValue(extraction() as never);
    vi.mocked(importLeadFromLinkedIn).mockResolvedValue(importResult());

    await addLeadFromIdentifier({
      full_name: "Jane Doe",
      identifier: { kind: "domain", domain: "acme.com" },
      list_ids: [LIST_ID],
      typed: {
        email: "typed@acme.com",
        job_title: "Founder",
        location: "Austin, TX",
        phone: "(555) 123-4567",
        priority: "high",
      },
    });

    // A typed address is never looked up.
    expect(lookupEmailCached).not.toHaveBeenCalled();
    expect(createLead).toHaveBeenCalledWith(
      expect.objectContaining({
        email: "typed@acme.com",
        company: "Acme",
        job_title: "Founder",
        location: "Austin, TX",
        phone: "(555) 123-4567",
        priority: "high",
      }),
    );
  });
});
