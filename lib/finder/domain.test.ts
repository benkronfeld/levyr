import { describe, expect, it } from "vitest";

import {
  bioSearchQuery,
  normalizeDomain,
  normalizeFullName,
} from "./domain";

describe("normalizeDomain", () => {
  it("normalizes common pasted forms", () => {
    expect(normalizeDomain("Acme.com")).toBe("acme.com");
    expect(normalizeDomain("www.acme.com")).toBe("acme.com");
    expect(normalizeDomain("https://www.acme.com/about?x=1")).toBe("acme.com");
    expect(normalizeDomain("  acme.co.uk.  ")).toBe("acme.co.uk");
  });

  it("rejects non-domains", () => {
    expect(normalizeDomain("")).toBeNull();
    expect(normalizeDomain("acme")).toBeNull();
    expect(normalizeDomain("192.168.0.1")).toBeNull();
    expect(normalizeDomain("not a domain")).toBeNull();
    expect(normalizeDomain("ftp://acme.com")).toBeNull();
  });
});

describe("normalizeFullName", () => {
  it("collapses whitespace so cache keys match", () => {
    expect(normalizeFullName("  Jane   Doe ")).toBe("Jane Doe");
  });
});

describe("bioSearchQuery", () => {
  it("quotes the name and includes the domain", () => {
    expect(bioSearchQuery("Jane Doe", "acme.com")).toBe(
      '"Jane Doe" acme.com',
    );
  });
});
