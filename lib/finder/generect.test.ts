import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/usage/record", () => ({ recordUsage: vi.fn() }));

import { recordUsage } from "@/lib/usage/record";

import {
  generectEmailFinder,
  generectErrorDetail,
  generectMetaError,
  linkedinProfileUrl,
  parseGenerectFinderResponse,
  splitFullName,
} from "./generect";

describe("parseGenerectFinderResponse", () => {
  it("reads a verified email", () => {
    expect(
      parseGenerectFinderResponse({
        data: {
          valid_email: "Jane.Doe@Acme.com",
          result: "valid",
          catch_all: false,
        },
      }),
    ).toEqual({
      email: "jane.doe@acme.com",
      status: "valid",
      domain: null,
    });
  });

  it("maps a catch-all domain to accept_all", () => {
    expect(
      parseGenerectFinderResponse({
        data: {
          valid_email: "jane@acme.com",
          result: "valid",
          catch_all: true,
        },
      }).status,
    ).toBe("accept_all");
  });

  it("reports an invalid result", () => {
    expect(
      parseGenerectFinderResponse({
        data: { valid_email: "jane@acme.com", result: "invalid" },
      }).status,
    ).toBe("invalid");
  });

  it("stores a missing email as unknown", () => {
    expect(
      parseGenerectFinderResponse({
        data: { valid_email: null, result: "unknown", catch_all: false },
      }),
    ).toEqual({ email: null, status: "unknown", domain: null });
  });

  it("keeps a not-found invalid result hidden but stored", () => {
    expect(
      parseGenerectFinderResponse({
        data: { valid_email: null, result: "invalid" },
      }),
    ).toEqual({ email: null, status: "invalid", domain: null });
  });

  it("tolerates a missing data object", () => {
    expect(parseGenerectFinderResponse({})).toEqual({
      email: null,
      status: "unknown",
      domain: null,
    });
  });
});

describe("generectErrorDetail", () => {
  it("reads the detail string", () => {
    expect(generectErrorDetail({ detail: "Insufficient funds." })).toBe(
      "Insufficient funds.",
    );
  });

  it("returns null for unknown shapes", () => {
    expect(generectErrorDetail({})).toBeNull();
    expect(generectErrorDetail(null)).toBeNull();
    expect(generectErrorDetail({ detail: { field: ["bad"] } })).toBeNull();
  });
});

describe("generectMetaError", () => {
  it("reads a meta error", () => {
    expect(
      generectMetaError({ meta: { status: "error", error: "Lookup failed" } }),
    ).toBe("Lookup failed");
  });

  it("ignores a successful meta block", () => {
    expect(generectMetaError({ meta: { status: "ok" } })).toBeNull();
    expect(generectMetaError({})).toBeNull();
    expect(generectMetaError(null)).toBeNull();
  });
});

describe("splitFullName", () => {
  it("splits first and last names", () => {
    expect(splitFullName("Jane Doe")).toEqual({ first: "Jane", last: "Doe" });
    expect(splitFullName("Mary Jane Watson")).toEqual({
      first: "Mary",
      middle: "Jane",
      last: "Watson",
    });
  });

  it("drops titles, nicknames and credentials, and keeps surname particles", () => {
    expect(splitFullName('Dr. Robert "Bob" Q. Smith Jr., PhD')).toEqual({
      first: "Robert",
      middle: "Q",
      last: "Smith",
    });
    expect(splitFullName("Anna van der Berg")).toEqual({
      first: "Anna",
      last: "van der Berg",
    });
    expect(splitFullName("Doe, Jane")).toEqual({ first: "Jane", last: "Doe" });
    expect(splitFullName("Jane Doe (she/her) MBA")).toEqual({
      first: "Jane",
      last: "Doe",
    });
  });

  it("refuses a single-token name", () => {
    expect(splitFullName("Cher")).toBeNull();
    expect(splitFullName("   ")).toBeNull();
  });
});

describe("linkedinProfileUrl", () => {
  it("builds a profile URL from a slug", () => {
    expect(linkedinProfileUrl("jane-doe")).toBe(
      "https://www.linkedin.com/in/jane-doe",
    );
    expect(linkedinProfileUrl("/jane-doe/")).toBe(
      "https://www.linkedin.com/in/jane-doe",
    );
  });

  it("passes a full URL through", () => {
    expect(linkedinProfileUrl("https://www.linkedin.com/in/jane-doe")).toBe(
      "https://www.linkedin.com/in/jane-doe",
    );
  });
});

describe("usage recording", () => {
  const INPUT = { fullName: "Jane Doe", domain: "acme.com", company: null };
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubEnv("GENERECT_API_KEY", "test-key");
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    vi.mocked(recordUsage).mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ["an email", () => Response.json({ data: { valid_email: "jane@acme.com", result: "valid" } }), "ok"],
    ["no email", () => Response.json({ data: { valid_email: null } }), "not_found"],
    ["a 404", () => new Response("{}", { status: 404 }), "not_found"],
    ["a server error", () => new Response("{}", { status: 500 }), "error"],
    [
      "a meta error",
      () => Response.json({ meta: { status: "error", error: "failed" } }),
      "error",
    ],
  ] as const)(
    "records one request answered with %s",
    async (_label, response, outcome) => {
      fetchMock.mockResolvedValue(response());

      await generectEmailFinder.find(INPUT).catch(() => undefined);

      // Exactly these keys: no name, domain, or address.
      expect(vi.mocked(recordUsage).mock.calls).toEqual([
        [{ provider: "generect", outcome }],
      ]);
    },
  );

  it("records nothing for rejected input or a missing key", async () => {
    await expect(
      generectEmailFinder.find({ fullName: null, domain: null, company: null }),
    ).rejects.toThrow();

    vi.stubEnv("GENERECT_API_KEY", "");
    // lib/env caches a key once read, so load a fresh copy.
    vi.resetModules();
    const fresh = await import("./generect");
    await expect(fresh.generectEmailFinder.find(INPUT)).rejects.toThrow();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(recordUsage).not.toHaveBeenCalled();
  });
});
