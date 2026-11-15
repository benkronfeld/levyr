import { describe, expect, it } from "vitest";

import {
  AUTOMATIC_COLOR_COUNT,
  FOLDER_COLORS,
  folderColor,
  folderColorIndex,
  isFolderColorName,
} from "./folder-color";
import type { FolderColorName } from "./folder-color";

const UUID_LIKE_IDS = [
  "0b6f3a52-1c4d-4e5f-8a9b-0c1d2e3f4a5b",
  "1c7e4b63-2d5e-4f60-9bac-1d2e3f4a5b6c",
  "2d8f5c74-3e6f-4061-acbd-2e3f4a5b6c7d",
  "3e906d85-4f70-4172-bdce-3f4a5b6c7d8e",
  "4fa17e96-5081-4283-ceef-4a5b6c7d8e9f",
  "50b28fa7-6192-4394-dff0-5b6c7d8e9fa0",
  "61c390b8-72a3-44a5-e001-6c7d8e9fa0b1",
  "72d4a1c9-83b4-45b6-f112-7d8e9fa0b1c2",
];

describe("folderColor", () => {
  it("is deterministic for the same folder id", () => {
    for (const id of UUID_LIKE_IDS) {
      expect(folderColor(id)).toBe(folderColor(id));
      expect(folderColorIndex(id)).toBe(folderColorIndex(id));
    }
  });

  it("maps every id within the automatic palette bounds", () => {
    const ids = [...UUID_LIKE_IDS, "", "a", "folder-without-uuid"];
    for (const id of ids) {
      const index = folderColorIndex(id);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(AUTOMATIC_COLOR_COUNT);
      expect(index).toBeLessThan(FOLDER_COLORS.length);
      expect(FOLDER_COLORS).toContain(folderColor(id));
    }
  });

  it("never assigns the opt-in brown automatically", () => {
    const ids = [
      ...UUID_LIKE_IDS,
      "",
      "a",
      "folder-without-uuid",
      "0b6f3a52-1c4d-4e5f-8a9b-0c1d2e3f4a5b",
    ];
    for (const id of ids) {
      expect(folderColor(id).name).not.toBe("brown");
      expect(FOLDER_COLORS[folderColorIndex(id)].name).not.toBe("brown");
    }
  });

  it("keeps automatic assignment within the original ten entries", () => {
    expect(AUTOMATIC_COLOR_COUNT).toBe(10);
    expect(FOLDER_COLORS.length).toBeGreaterThan(AUTOMATIC_COLOR_COUNT);
    expect(FOLDER_COLORS[AUTOMATIC_COLOR_COUNT - 1].name).toBe("pink");
    expect(FOLDER_COLORS[AUTOMATIC_COLOR_COUNT].name).toBe("brown");
  });

  it("assigns more than one color across distinct ids", () => {
    const names = new Set(UUID_LIKE_IDS.map((id) => folderColor(id).name));
    expect(names.size).toBeGreaterThan(1);
  });

  it("does not change the id resolution between calls", () => {
    const first = UUID_LIKE_IDS.map((id) => folderColorIndex(id));
    const second = UUID_LIKE_IDS.map((id) => folderColorIndex(id));
    expect(second).toEqual(first);
  });
});

describe("folderColor with a stored color", () => {
  it("returns the stored palette entry regardless of the id", () => {
    for (const id of UUID_LIKE_IDS) {
      const stored = folderColor(id, "violet");
      expect(stored.name).toBe("violet");
      expect(stored).toBe(
        FOLDER_COLORS.find((entry) => entry.name === "violet"),
      );
    }
  });

  it("returns brown when it is stored, even though it is never automatic", () => {
    for (const id of UUID_LIKE_IDS) {
      const brown = folderColor(id, "brown");
      expect(brown.name).toBe("brown");
      expect(brown).toBe(FOLDER_COLORS.find((entry) => entry.name === "brown"));
    }
  });

  it("falls back to the id hash for null or undefined", () => {
    for (const id of UUID_LIKE_IDS) {
      expect(folderColor(id, null)).toBe(folderColor(id));
      expect(folderColor(id, undefined)).toBe(folderColor(id));
    }
  });

  it("falls back to the id hash for an unknown stored value", () => {
    const bogus = "chartreuse" as FolderColorName;
    for (const id of UUID_LIKE_IDS) {
      expect(folderColor(id, bogus)).toBe(folderColor(id));
    }
  });
});

describe("isFolderColorName", () => {
  it("accepts every palette name", () => {
    for (const entry of FOLDER_COLORS) {
      expect(isFolderColorName(entry.name)).toBe(true);
    }
  });

  it("rejects anything outside the palette", () => {
    expect(isFolderColorName("auto")).toBe(false);
    expect(isFolderColorName("")).toBe(false);
    expect(isFolderColorName("RED")).toBe(false);
    expect(isFolderColorName("chartreuse")).toBe(false);
  });
});

describe("FOLDER_COLORS", () => {
  it("exposes non-empty class strings for every entry", () => {
    expect(FOLDER_COLORS.length).toBeGreaterThan(0);
    for (const entry of FOLDER_COLORS) {
      for (const value of [
        entry.name,
        entry.icon,
        entry.dot,
        entry.rail,
        entry.nestedIcon,
      ]) {
        expect(typeof value).toBe("string");
        expect(value.length).toBeGreaterThan(0);
      }
    }
  });

  it("uses unique palette names and icon classes", () => {
    expect(new Set(FOLDER_COLORS.map((entry) => entry.name)).size).toBe(
      FOLDER_COLORS.length,
    );
    expect(new Set(FOLDER_COLORS.map((entry) => entry.icon)).size).toBe(
      FOLDER_COLORS.length,
    );
  });
});
