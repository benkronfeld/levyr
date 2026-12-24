import { describe, expect, it } from "vitest";

import { folderColor, type FolderColorName } from "@/lib/lists/folder-color";
import { TAG_COLORS, tagBadgeClass, tagColor } from "./color";

const TAG_ID = "9f0c6f43-5f52-4a4c-9c4d-2d4f1e9a8b71";

describe("tagColor", () => {
  it("uses the same automatic hash as folders", () => {
    expect(tagColor(TAG_ID)).toEqual(folderColor(TAG_ID));
  });

  it("prefers a stored palette name", () => {
    expect(tagColor(TAG_ID, "violet").name).toBe("violet");
    expect(tagColor(TAG_ID, "brown").name).toBe("brown");
  });

  it("falls back for null or unknown stored values", () => {
    expect(tagColor(TAG_ID, null)).toEqual(folderColor(TAG_ID));
    expect(tagColor(TAG_ID, "chartreuse" as FolderColorName)).toEqual(
      folderColor(TAG_ID),
    );
  });
});

describe("tagBadgeClass", () => {
  it("returns a distinct static class per palette entry", () => {
    const classes = TAG_COLORS.map((entry) =>
      tagBadgeClass(TAG_ID, entry.name),
    );

    expect(new Set(classes).size).toBe(TAG_COLORS.length);
    for (const value of classes) {
      expect(value).toMatch(/^border border-\S+ text-\S+$/);
    }
  });

  it("changes with the stored color", () => {
    expect(tagBadgeClass(TAG_ID, "red")).not.toBe(
      tagBadgeClass(TAG_ID, "sky"),
    );
  });
});
