import { describe, expect, it } from "vitest";

import { COLOR_NAMES } from "@/lib/lists/folder-color";
import { tagColorUpdateSchema, tagLinkSchema } from "./schema";

const TAG_ID = "3f0f3a3e-6c39-4f4e-9a64-1c7f5d2b8e10";

describe("tagColorUpdateSchema", () => {
  it("accepts every palette name and null", () => {
    for (const name of COLOR_NAMES) {
      expect(tagColorUpdateSchema.safeParse({ color: name }).success).toBe(true);
    }
    expect(tagColorUpdateSchema.safeParse({ color: null }).success).toBe(true);
  });

  it("rejects unknown colors and a missing color", () => {
    expect(tagColorUpdateSchema.safeParse({ color: "chartreuse" }).success).toBe(
      false,
    );
    expect(tagColorUpdateSchema.safeParse({}).success).toBe(false);
  });
});

describe("tagLinkSchema", () => {
  it("requires a tag id", () => {
    expect(tagLinkSchema.safeParse({ tag_id: TAG_ID }).success).toBe(true);
    expect(tagLinkSchema.safeParse({ tag_id: "nope" }).success).toBe(false);
    expect(tagLinkSchema.safeParse({}).success).toBe(false);
  });
});
