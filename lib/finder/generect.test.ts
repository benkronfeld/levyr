import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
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
      first: "Mary Jane",
      last: "Watson",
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
