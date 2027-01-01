import { describe, expect, it } from "vitest";

import { COLOR_NAMES } from "@/lib/lists/folder-color";
import { nextTagColor } from "./color";
import { tagLinkSchema, tagUpdateSchema } from "./schema";
import { tagNameTaken } from "./types";

const TAG_ID = "3f0f3a3e-6c39-4f4e-9a64-1c7f5d2b8e10";

describe("tagUpdateSchema", () => {
  it("accepts every palette name and null", () => {
    for (const name of COLOR_NAMES) {
      expect(tagUpdateSchema.safeParse({ color: name }).success).toBe(true);
    }
    expect(tagUpdateSchema.safeParse({ color: null }).success).toBe(true);
  });

  it("normalizes a new name", () => {
    expect(tagUpdateSchema.parse({ name: "  Series   A " })).toEqual({
      name: "Series A",
    });
  });

  it("rejects unknown colors, blank names, and an empty change", () => {
    expect(tagUpdateSchema.safeParse({ color: "chartreuse" }).success).toBe(
      false,
    );
    expect(tagUpdateSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(tagUpdateSchema.safeParse({}).success).toBe(false);
  });
});

describe("tagNameTaken", () => {
  const tags = [
    { id: "a", name: "Fintech", color: null },
    { id: "b", name: "SaaS", color: null },
  ];

  it("ignores case and the tag being renamed", () => {
    expect(tagNameTaken(tags, "b", "FINTECH")).toBe(true);
    expect(tagNameTaken(tags, "a", "FINTECH")).toBe(false);
    expect(tagNameTaken(tags, "a", "Health")).toBe(false);
  });
});

describe("nextTagColor", () => {
  it("steps through the palette and wraps", () => {
    expect(nextTagColor(COLOR_NAMES[0])).toBe(COLOR_NAMES[1]);
    expect(nextTagColor(COLOR_NAMES[COLOR_NAMES.length - 1])).toBe(
      COLOR_NAMES[0],
    );
  });
});

describe("tagLinkSchema", () => {
  it("requires a tag id", () => {
    expect(tagLinkSchema.safeParse({ tag_id: TAG_ID }).success).toBe(true);
    expect(tagLinkSchema.safeParse({ tag_id: "nope" }).success).toBe(false);
    expect(tagLinkSchema.safeParse({}).success).toBe(false);
  });
});
