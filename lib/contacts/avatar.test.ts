import { describe, expect, it } from "vitest";

import {
  AVATAR_TONES,
  avatarTone,
  avatarToneIndex,
  companyInitial,
  personInitials,
} from "./avatar";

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

describe("personInitials", () => {
  it("uses the first letter of the first and last words", () => {
    expect(personInitials("Adam Wax")).toBe("AW");
    expect(personInitials("Mary Jane Watson")).toBe("MW");
  });

  it("uses one letter for a single word", () => {
    expect(personInitials("Cher")).toBe("C");
    expect(personInitials("  Cher  ")).toBe("C");
  });

  it("collapses extra whitespace", () => {
    expect(personInitials("  Ada   Lovelace  ")).toBe("AL");
    expect(personInitials("Ada\tLovelace")).toBe("AL");
  });

  it("returns ? for empty or whitespace-only names", () => {
    expect(personInitials("")).toBe("?");
    expect(personInitials("   ")).toBe("?");
    expect(personInitials("\t\n ")).toBe("?");
  });

  it("handles punctuation and unicode without splitting code points", () => {
    expect(personInitials("émile zola")).toBe("ÉZ");
    expect(personInitials("O'Brien, Sean")).toBe("OS");
    expect(personInitials("😀 Smith")).toBe("😀S");
  });
});

describe("companyInitial", () => {
  it("takes the first non-space character, uppercased", () => {
    expect(companyInitial("Nardello & Co.")).toBe("N");
    expect(companyInitial("  acme labs")).toBe("A");
  });

  it("handles unicode without splitting code points", () => {
    expect(companyInitial("émile")).toBe("É");
    expect(companyInitial("😀 Holdings")).toBe("😀");
  });

  it("returns ? for empty or whitespace-only names", () => {
    expect(companyInitial("")).toBe("?");
    expect(companyInitial("   ")).toBe("?");
  });
});

describe("avatarTone", () => {
  it("is deterministic for the same id", () => {
    for (const id of UUID_LIKE_IDS) {
      expect(avatarTone(id)).toBe(avatarTone(id));
      expect(avatarToneIndex(id)).toBe(avatarToneIndex(id));
    }
  });

  it("maps every seed within the palette bounds", () => {
    const seeds = [...UUID_LIKE_IDS, "", "a", "record-without-uuid"];
    for (const seed of seeds) {
      const index = avatarToneIndex(seed);
      expect(index).toBeGreaterThanOrEqual(0);
      expect(index).toBeLessThan(AVATAR_TONES.length);
      expect(AVATAR_TONES).toContain(avatarTone(seed));
    }
  });

  it("assigns more than one tone across distinct ids", () => {
    const names = new Set(UUID_LIKE_IDS.map((id) => avatarTone(id).name));
    expect(names.size).toBeGreaterThan(1);
  });

  it("does not change between calls", () => {
    const first = UUID_LIKE_IDS.map((id) => avatarToneIndex(id));
    const second = UUID_LIKE_IDS.map((id) => avatarToneIndex(id));
    expect(second).toEqual(first);
  });
});

describe("AVATAR_TONES", () => {
  it("exposes non-empty class strings for every entry", () => {
    expect(AVATAR_TONES.length).toBeGreaterThan(0);
    for (const entry of AVATAR_TONES) {
      for (const value of [entry.name, entry.bg, entry.text]) {
        expect(typeof value).toBe("string");
        expect(value.length).toBeGreaterThan(0);
      }
    }
  });

  it("uses unique palette names", () => {
    expect(new Set(AVATAR_TONES.map((entry) => entry.name)).size).toBe(
      AVATAR_TONES.length,
    );
  });
});
