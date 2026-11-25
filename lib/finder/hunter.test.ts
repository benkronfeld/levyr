import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { hunterErrorId, parseHunterFinderResponse } from "./hunter";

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
