import { describe, expect, it } from "vitest";

import {
  MAX_TAG_NAME_LENGTH,
  autoTags,
  diffTags,
  normalizeTagName,
  tagNameKey,
} from "./tags";

describe("autoTags", () => {
  it("prefers the owner's tags and falls back to the industry", () => {
    expect(autoTags(["fintech", "Made up"], ["Fintech"], "Payments")).toEqual([
      "Fintech",
    ]);
    expect(autoTags(null, ["Fintech"], "Developer tools")).toEqual([
      "Developer tools",
    ]);
    expect(autoTags(null, [], null)).toEqual([]);
  });
});

describe("normalizeTagName", () => {
  it("trims and collapses internal whitespace", () => {
    expect(normalizeTagName("  Acme   Corp  ")).toBe("Acme Corp");
    expect(normalizeTagName("Acme Corp")).toBe("Acme Corp");
  });

  it("rejects empty and whitespace-only names", () => {
    expect(normalizeTagName("")).toBeNull();
    expect(normalizeTagName("    ")).toBeNull();
  });

  it("rejects control characters, including newlines and tabs", () => {
    expect(normalizeTagName("Acme\nCorp")).toBeNull();
    expect(normalizeTagName("Acme\tCorp")).toBeNull();
    expect(normalizeTagName("Acme\u0000Corp")).toBeNull();
  });

  it("caps the name at 50 characters", () => {
    expect(normalizeTagName("a".repeat(MAX_TAG_NAME_LENGTH))).toHaveLength(
      MAX_TAG_NAME_LENGTH,
    );
    expect(normalizeTagName("a".repeat(MAX_TAG_NAME_LENGTH + 1))).toBeNull();
  });
});

describe("tagNameKey", () => {
  it("lowercases and trims for case-insensitive comparison", () => {
    expect(tagNameKey("Acme")).toBe("acme");
    expect(tagNameKey("  ACME  ")).toBe("acme");
    expect(tagNameKey("Acme Corp")).toBe("acme corp");
  });
});

describe("diffTags", () => {
  it("adds and removes the changed ids", () => {
    expect(diffTags(["a", "b"], ["b", "c"])).toEqual({
      add: ["c"],
      remove: ["a"],
    });
  });

  it("dedupes both sides", () => {
    expect(diffTags(["a", "a", "b"], ["b", "b", "c", "c"])).toEqual({
      add: ["c"],
      remove: ["a"],
    });
    expect(diffTags([], [])).toEqual({ add: [], remove: [] });
  });

  it("returns no changes for identical selections", () => {
    expect(diffTags(["a", "b"], ["b", "a"])).toEqual({ add: [], remove: [] });
  });
});
