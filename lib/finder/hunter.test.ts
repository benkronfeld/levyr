import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/usage/record", () => ({ recordUsage: vi.fn() }));

import { recordUsage } from "@/lib/usage/record";

import {
  hunterEmailFinder,
  hunterErrorId,
  parseHunterFinderResponse,
} from "./hunter";

describe("parseHunterFinderResponse", () => {
  it("reads a verified email", () => {
    expect(
      parseHunterFinderResponse({
        data: {
          email: "Jane.Doe@Acme.com",
          domain: "acme.com",
          verification: { status: "valid" },
        },
      }),
    ).toEqual({
      email: "jane.doe@acme.com",
      status: "valid",
      domain: "acme.com",
      position: null,
      company: null,
    });
  });

  it("reads the employer and position Hunter resolved", () => {
    expect(
      parseHunterFinderResponse({
        data: {
          email: "jane@acme.com",
          domain: "acme.com",
          position: "Product Designer",
          company: "Acme Corporation",
          verification: { status: "valid" },
        },
      }),
    ).toEqual({
      email: "jane@acme.com",
      status: "valid",
      domain: "acme.com",
      position: "Product Designer",
      company: "Acme Corporation",
    });
  });

  it("maps accept_all", () => {
    expect(
      parseHunterFinderResponse({
        data: {
          email: "jane@acme.com",
          domain: "acme.com",
          verification: { status: "accept_all" },
        },
      }).status,
    ).toBe("accept_all");
  });

  it("falls back to the accept_all flag when verification is absent", () => {
    expect(
      parseHunterFinderResponse({
        data: { email: "jane@acme.com", accept_all: true },
      }).status,
    ).toBe("accept_all");

    expect(
      parseHunterFinderResponse({ data: { email: "jane@acme.com" } }).status,
    ).toBe("unknown");
  });

  it("stores a missing email as unknown", () => {
    expect(parseHunterFinderResponse({ data: { email: null } })).toEqual({
      email: null,
      status: "unknown",
      domain: null,
      position: null,
      company: null,
    });
  });

  it("tolerates a missing data object", () => {
    expect(parseHunterFinderResponse({})).toEqual({
      email: null,
      status: "unknown",
      domain: null,
      position: null,
      company: null,
    });
  });
});

describe("hunterErrorId", () => {
  it("reads the first error id", () => {
    expect(
      hunterErrorId({ errors: [{ id: "invalid_domain", code: 400 }] }),
    ).toBe("invalid_domain");
  });

  it("returns null for unknown shapes", () => {
    expect(hunterErrorId({})).toBeNull();
    expect(hunterErrorId(null)).toBeNull();
  });
});

describe("usage recording", () => {
  const INPUT = { fullName: "Jane Doe", domain: "acme.com", company: null };
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv("HUNTER_API_KEY", "test-key");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    vi.mocked(recordUsage).mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ["an email", () => Response.json({ data: { email: "jane@acme.com" } }), "ok"],
    ["no email", () => Response.json({ data: { email: null } }), "not_found"],
    ["a 404", () => new Response("{}", { status: 404 }), "not_found"],
    ["a server error", () => new Response("{}", { status: 500 }), "error"],
  ] as const)(
    "records one request answered with %s",
    async (_label, response, outcome) => {
      fetchMock.mockResolvedValue(response());

      await hunterEmailFinder.find(INPUT).catch(() => undefined);

      // Exactly these keys: no name, domain, or address.
      expect(vi.mocked(recordUsage).mock.calls).toEqual([
        [{ provider: "hunter", outcome }],
      ]);
    },
  );

  it("records nothing for rejected input or a missing key", async () => {
    await expect(
      hunterEmailFinder.find({ fullName: null, domain: null, company: null }),
    ).rejects.toThrow();

    vi.stubEnv("HUNTER_API_KEY", "");
    // lib/env caches a key once read, so load a fresh copy.
    vi.resetModules();
    const fresh = await import("./hunter");
    await expect(fresh.hunterEmailFinder.find(INPUT)).rejects.toThrow();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(recordUsage).not.toHaveBeenCalled();
  });
});
