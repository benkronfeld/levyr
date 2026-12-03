import { describe, expect, it } from "vitest";

import {
  COMPANY_SEARCH_COLUMNS,
  LEAD_SEARCH_COLUMNS,
  MAX_SEARCH_TERM_LENGTH,
  buildOrIlikeFilter,
  sanitizeSearchTerm,
  toPostgrestIlikePattern,
} from "./search";

describe("sanitizeSearchTerm", () => {
  it("trims and collapses whitespace", () => {
    expect(sanitizeSearchTerm("  Acme   Corp  ")).toBe("Acme Corp");
    expect(sanitizeSearchTerm("Acme Corp")).toBe("Acme Corp");
  });

  it("returns null for empty input", () => {
    expect(sanitizeSearchTerm("")).toBeNull();
    expect(sanitizeSearchTerm("   ")).toBeNull();
    expect(sanitizeSearchTerm("\u0000\u0007")).toBeNull();
  });

  it("strips control characters", () => {
    expect(sanitizeSearchTerm("Acme\u0000Corp")).toBe("Acme Corp");
    expect(sanitizeSearchTerm("Acme\nCorp")).toBe("Acme Corp");
    expect(sanitizeSearchTerm("Acme\tCorp")).toBe("Acme Corp");
  });

  it("caps the term at 100 characters", () => {
    const long = "a".repeat(150);
    const sanitized = sanitizeSearchTerm(long);
    expect(sanitized).not.toBeNull();
    expect(sanitized).toHaveLength(MAX_SEARCH_TERM_LENGTH);
  });
});

describe("toPostgrestIlikePattern", () => {
  it("wraps a plain term in wildcards and quotes", () => {
    expect(toPostgrestIlikePattern("bob")).toBe('"%bob%"');
  });

  it("escapes LIKE metacharacters", () => {
    expect(toPostgrestIlikePattern("50%")).toBe(String.raw`"%50\\%%"`);
    expect(toPostgrestIlikePattern("a_b")).toBe(String.raw`"%a\\_b%"`);
    expect(toPostgrestIlikePattern("a\\b")).toBe(String.raw`"%a\\\\b%"`);
  });

  it("escapes double quotes for PostgREST", () => {
    expect(toPostgrestIlikePattern('a"b')).toBe(String.raw`"%a\"b%"`);
  });

  it("leaves PostgREST delimiters safe inside the quotes", () => {
    expect(toPostgrestIlikePattern("a,b(c):d.e*f")).toBe(
      '"%a,b(c):d.e*f%"',
    );
  });
});

describe("buildOrIlikeFilter", () => {
  it("joins one term per column with commas", () => {
    expect(buildOrIlikeFilter(["full_name"], "bob")).toBe(
      'full_name.ilike."%bob%"',
    );
    expect(buildOrIlikeFilter(["full_name", "email"], "bob")).toBe(
      'full_name.ilike."%bob%",email.ilike."%bob%"',
    );
  });

  it("does not split on commas inside the term", () => {
    expect(buildOrIlikeFilter(["full_name"], "a,b(c)")).toBe(
      'full_name.ilike."%a,b(c)%"',
    );
  });

  it("never accepts arbitrary column names", () => {
    expect(() => buildOrIlikeFilter(["full_name;drop table leads"], "x")).toThrow(
      "Unsafe search column",
    );
    expect(() => buildOrIlikeFilter(['full_name"'], "x")).toThrow(
      "Unsafe search column",
    );
  });

  it("exposes the fixed searchable column lists", () => {
    expect(LEAD_SEARCH_COLUMNS).toEqual([
      "full_name",
      "email",
      "company",
      "job_title",
      "location",
    ]);
    expect(COMPANY_SEARCH_COLUMNS).toEqual(["name", "website", "location"]);
  });
});
