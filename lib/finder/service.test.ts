import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/supabase/found-emails", () => ({
  findFoundEmail: vi.fn(),
  insertFoundEmail: vi.fn(),
}));
vi.mock("./provider", () => ({ emailFinderProvider: vi.fn() }));

import type { FoundEmailRow } from "@/lib/supabase/found-emails";
import {
  findFoundEmail,
  insertFoundEmail,
} from "@/lib/supabase/found-emails";

import { emailFinderProvider } from "./provider";
import { hasDisplayableEmail, lookupEmailCached } from "./service";

const LOOKUP_ID = "11111111-1111-4111-8111-111111111111";

function row(overrides: Partial<FoundEmailRow> = {}): FoundEmailRow {
  return {
    id: LOOKUP_ID,
    full_name: "Jane Doe",
    domain: "acme.com",
    email: "jane@acme.com",
    hunter_status: "valid",
    provider: "generect",
    looked_up_at: "2026-11-19T12:00:00.000Z",
    ...overrides,
  };
}

const find = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(emailFinderProvider).mockReturnValue({ name: "generect", find });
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

  it("returns a cached name+domain answer without calling the provider", async () => {
    vi.mocked(findFoundEmail).mockResolvedValue(row());

    const result = await lookupEmailCached({
      fullName: "Jane Doe",
      domain: "acme.com",
    });

    expect(find).not.toHaveBeenCalled();
    expect(result).toEqual({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
      position: null,
      company: null,
    });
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

  it("keeps a paid lookup when the cache write fails", async () => {
    vi.mocked(findFoundEmail).mockResolvedValue(null);
    find.mockResolvedValue({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
    });
    vi.mocked(insertFoundEmail).mockRejectedValue(new Error("insert failed"));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const result = await lookupEmailCached({
        fullName: "Jane Doe",
        domain: "acme.com",
      });
      expect(result.email).toBe("jane@acme.com");
      expect(errorSpy).toHaveBeenCalledWith(
        "lookupEmailCached cache write failed:",
        "Error",
      );
    } finally {
      errorSpy.mockRestore();
    }
  });
});

describe("hasDisplayableEmail", () => {
  it("accepts only a displayable status with an address", () => {
    expect(
      hasDisplayableEmail({
        email: "jane@acme.com",
        status: "valid",
        domain: "acme.com",
      }),
    ).toBe(true);
    expect(
      hasDisplayableEmail({
        email: "jane@acme.com",
        status: "accept_all",
        domain: "acme.com",
      }),
    ).toBe(true);
    expect(
      hasDisplayableEmail({
        email: "jane@acme.com",
        status: "unknown",
        domain: "acme.com",
      }),
    ).toBe(false);
    expect(
      hasDisplayableEmail({
        email: null,
        status: "valid",
        domain: "acme.com",
      }),
    ).toBe(false);
  });
});
