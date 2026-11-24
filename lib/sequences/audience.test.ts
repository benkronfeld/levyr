import { describe, expect, it } from "vitest";

import {
  classifyAudience,
  emailDomain,
  isRecentlyEmailed,
} from "./audience";
import type { AudienceLead, AudienceSignals } from "./types";

const NOW = new Date("2026-11-15T12:00:00.000Z");
const DAY_MS = 86_400_000;

function lead(
  id: string,
  email: string | null,
  listIds: string[] = ["list-1"],
): AudienceLead {
  return {
    id,
    full_name: `Lead ${id}`,
    email,
    company: null,
    job_title: null,
    list_ids: listIds,
  };
}

function signals(overrides: Partial<AudienceSignals> = {}): AudienceSignals {
  return {
    suppressedEmails: new Set<string>(),
    suppressedDomains: new Set<string>(),
    activeEnrollmentLeadIds: new Set<string>(),
    lastSentAtByLeadId: new Map<string, string>(),
    ...overrides,
  };
}

describe("emailDomain", () => {
  it("returns the lowercased domain", () => {
    expect(emailDomain("Jane@Example.COM")).toBe("example.com");
    expect(emailDomain("  a@b.co  ")).toBe("b.co");
  });

  it("returns null for unusable addresses", () => {
    expect(emailDomain("no-at-sign")).toBeNull();
    expect(emailDomain("jane@")).toBeNull();
    expect(emailDomain("")).toBeNull();
  });
});

describe("isRecentlyEmailed", () => {
  it("includes exactly the 30-day boundary", () => {
    const boundary = new Date(NOW.getTime() - 30 * DAY_MS).toISOString();
    expect(isRecentlyEmailed(boundary, NOW)).toBe(true);
  });

  it("rejects anything older than the window", () => {
    const older = new Date(NOW.getTime() - 30 * DAY_MS - 1).toISOString();
    expect(isRecentlyEmailed(older, NOW)).toBe(false);
  });

  it("treats missing and invalid timestamps as not recent", () => {
    expect(isRecentlyEmailed(null, NOW)).toBe(false);
    expect(isRecentlyEmailed(undefined, NOW)).toBe(false);
    expect(isRecentlyEmailed("not-a-date", NOW)).toBe(false);
  });
});

describe("classifyAudience", () => {
  it("excludes suppressed emails before every other rule", () => {
    const result = classifyAudience(
      [lead("l1", "Jane@Example.com")],
      signals({
        suppressedEmails: new Set(["jane@example.com"]),
        activeEnrollmentLeadIds: new Set(["l1"]),
      }),
      NOW,
    );

    expect(result.counts).toEqual({
      included: 0,
      warned: 0,
      blocked: 0,
      suppressed: 1,
    });
    expect(result.entries[0]?.reason).toBe("suppressed_email");
  });

  it("excludes a suppressed domain, case-insensitively", () => {
    const result = classifyAudience(
      [lead("l1", "jane@Example.com")],
      signals({ suppressedDomains: new Set(["example.com"]) }),
      NOW,
    );

    expect(result.buckets.suppressed[0]?.reason).toBe("suppressed_domain");
  });

  it("blocks an actively enrolled lead", () => {
    const result = classifyAudience(
      [lead("l1", "jane@example.com")],
      signals({ activeEnrollmentLeadIds: new Set(["l1"]) }),
      NOW,
    );

    expect(result.buckets.blocked[0]?.reason).toBe("active_enrollment");
    expect(result.buckets.included).toHaveLength(0);
  });

  it("blocks a lead with no email address", () => {
    const result = classifyAudience([lead("l1", null)], signals(), NOW);

    expect(result.buckets.blocked[0]?.reason).toBe("no_email");
    expect(result.buckets.included).toHaveLength(0);
  });

  it("warns for a lead emailed inside 30 days but keeps them included", () => {
    const result = classifyAudience(
      [lead("l1", "jane@example.com")],
      signals({
        lastSentAtByLeadId: new Map([
          ["l1", new Date(NOW.getTime() - 5 * DAY_MS).toISOString()],
        ]),
      }),
      NOW,
    );

    expect(result.buckets.warned[0]?.reason).toBe("emailed_recently");
    expect(result.buckets.included).toHaveLength(0);
  });

  it("includes an otherwise eligible lead", () => {
    const result = classifyAudience(
      [lead("l1", "jane@example.com")],
      signals(),
      NOW,
    );

    expect(result.counts.included).toBe(1);
    expect(result.entries[0]?.bucket).toBe("included");
  });

  it("dedupes by lead id and merges list memberships", () => {
    const result = classifyAudience(
      [
        lead("l1", "jane@example.com", ["list-1"]),
        lead("l1", "jane@example.com", ["list-2", "list-1"]),
      ],
      signals(),
      NOW,
    );

    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]?.lead.list_ids).toEqual(["list-1", "list-2"]);
  });

  it("dedupes by email even when two candidate rows have different ids", () => {
    const result = classifyAudience(
      [
        lead("l1", "jane@example.com", ["list-1"]),
        lead("l2", "JANE@example.com", ["list-2"]),
      ],
      signals(),
      NOW,
    );

    expect(result.entries).toHaveLength(1);
    expect(result.entries[0]?.lead.id).toBe("l1");
    expect(result.entries[0]?.lead.list_ids).toEqual(["list-1", "list-2"]);
  });

  it("keeps each bucket disjoint and counts the partition", () => {
    const result = classifyAudience(
      [
        lead("suppressed", "blocked@example.com"),
        lead("blocked", "active@example.com"),
        lead("warned", "recent@example.com"),
        lead("included", "new@example.com"),
      ],
      signals({
        suppressedEmails: new Set(["blocked@example.com"]),
        activeEnrollmentLeadIds: new Set(["blocked"]),
        lastSentAtByLeadId: new Map([
          ["warned", new Date(NOW.getTime() - DAY_MS).toISOString()],
        ]),
      }),
      NOW,
    );

    expect(result.counts).toEqual({
      included: 1,
      warned: 1,
      blocked: 1,
      suppressed: 1,
    });
    expect(
      Object.values(result.buckets).flat().length,
    ).toBe(4);
  });
});
