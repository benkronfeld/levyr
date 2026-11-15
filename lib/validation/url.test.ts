import { describe, expect, it } from "vitest";

import { normalizeOptionalHttpUrl, optionalHttpUrlSchema } from "./url";

describe("normalizeOptionalHttpUrl", () => {
  it("returns null for empty or whitespace-only input", () => {
    expect(normalizeOptionalHttpUrl("")).toBeNull();
    expect(normalizeOptionalHttpUrl("   ")).toBeNull();
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeOptionalHttpUrl("  https://example.com/in/ben  ")).toBe(
      "https://example.com/in/ben",
    );
  });

  it("prepends https when no scheme is present", () => {
    expect(normalizeOptionalHttpUrl("example.com")).toBe("https://example.com/");
    expect(normalizeOptionalHttpUrl("www.example.com/in/ben")).toBe(
      "https://www.example.com/in/ben",
    );
    expect(normalizeOptionalHttpUrl("example.com:8443/path")).toBe(
      "https://example.com:8443/path",
    );
  });

  it("keeps http and https schemes", () => {
    expect(normalizeOptionalHttpUrl("http://example.com/x")).toBe(
      "http://example.com/x",
    );
    expect(normalizeOptionalHttpUrl("HTTPS://Example.com/X")).toBe(
      "https://example.com/X",
    );
  });

  it("rejects schemes other than http and https", () => {
    expect(normalizeOptionalHttpUrl("ftp://example.com")).toBeNull();
    expect(normalizeOptionalHttpUrl("javascript://alert(1)")).toBeNull();
  });

  it("rejects embedded credentials", () => {
    expect(normalizeOptionalHttpUrl("https://user:pass@example.com")).toBeNull();
    expect(normalizeOptionalHttpUrl("https://user@example.com")).toBeNull();
  });

  it("rejects malformed hosts", () => {
    expect(normalizeOptionalHttpUrl("https://")).toBeNull();
    expect(normalizeOptionalHttpUrl("not a url")).toBeNull();
  });

  it("rejects values over 500 characters", () => {
    const longUrl = `https://example.com/${"a".repeat(500)}`;
    expect(normalizeOptionalHttpUrl(longUrl)).toBeNull();
  });
});

describe("optionalHttpUrlSchema", () => {
  it("normalizes a bare domain", () => {
    const parsed = optionalHttpUrlSchema.safeParse("example.com");
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toBe("https://example.com/");
  });

  it("turns an empty string into null", () => {
    const parsed = optionalHttpUrlSchema.safeParse("   ");
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toBeNull();
  });

  it("rejects invalid and non-http URLs", () => {
    expect(optionalHttpUrlSchema.safeParse("not a url").success).toBe(false);
    expect(optionalHttpUrlSchema.safeParse("ftp://example.com").success).toBe(
      false,
    );
    expect(
      optionalHttpUrlSchema.safeParse("https://user:pass@example.com").success,
    ).toBe(false);
  });

  it("bounds the raw length", () => {
    expect(optionalHttpUrlSchema.safeParse(`https://example.com/${"a".repeat(500)}`).success).toBe(
      false,
    );
  });
});
