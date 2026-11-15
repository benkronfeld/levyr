import { describe, expect, it } from "vitest";

import { isOwnerEmail } from "./owner";

describe("isOwnerEmail", () => {
  it("matches the exact owner address", () => {
    expect(isOwnerEmail("ben@example.com", "ben@example.com")).toBe(true);
  });

  it("ignores case and surrounding whitespace", () => {
    expect(isOwnerEmail("  Ben@Example.COM  ", " ben@example.com ")).toBe(true);
  });

  it("rejects a different address", () => {
    expect(isOwnerEmail("someone@example.com", "ben@example.com")).toBe(false);
  });

  it("does not match substrings", () => {
    expect(isOwnerEmail("ben@example.com.evil", "ben@example.com")).toBe(false);
    expect(isOwnerEmail("ben", "ben@example.com")).toBe(false);
  });

  it("fails closed when the session email is missing or empty", () => {
    expect(isOwnerEmail(null, "ben@example.com")).toBe(false);
    expect(isOwnerEmail(undefined, "ben@example.com")).toBe(false);
    expect(isOwnerEmail("", "ben@example.com")).toBe(false);
    expect(isOwnerEmail("   ", "ben@example.com")).toBe(false);
  });

  it("fails closed when the owner email is missing or empty", () => {
    expect(isOwnerEmail("ben@example.com", null)).toBe(false);
    expect(isOwnerEmail("ben@example.com", undefined)).toBe(false);
    expect(isOwnerEmail("ben@example.com", "")).toBe(false);
    expect(isOwnerEmail("ben@example.com", "   ")).toBe(false);
  });

  it("fails closed when both sides are empty", () => {
    expect(isOwnerEmail("", "")).toBe(false);
  });
});
