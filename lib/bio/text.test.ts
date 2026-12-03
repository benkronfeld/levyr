import { describe, expect, it } from "vitest";

import {
  BIO_MAX_CHARS,
  BIO_MAX_WORDS,
  bioFitsLimits,
  capBio,
  extractThreeSentences,
} from "./text";

describe("bioFitsLimits", () => {
  it("accepts text within both limits", () => {
    expect(
      bioFitsLimits("Jane leads design at Acme. She studied in Boston."),
    ).toBe(true);
  });

  it("rejects blank, over-word, and over-character text", () => {
    expect(bioFitsLimits("   ")).toBe(false);
    expect(bioFitsLimits(Array.from({ length: 66 }, () => "word").join(" "))).toBe(
      false,
    );
    expect(bioFitsLimits("a".repeat(BIO_MAX_CHARS + 1))).toBe(false);
  });
});

describe("capBio", () => {
  it("leaves a short bio untouched", () => {
    const bio = "Jane leads design at Acme. She studied in Boston.";
    expect(capBio(bio)).toBe(bio);
  });

  it("caps an over-long word count with an ellipsis", () => {
    const bio = Array.from({ length: 90 }, (_, index) => `word${index}`).join(
      " ",
    );

    const capped = capBio(bio);

    expect(capped.endsWith("…")).toBe(true);
    expect(capped.split(/\s+/).length).toBeLessThanOrEqual(BIO_MAX_WORDS);
  });

  it("never exceeds the cap when a word cut lands exactly on it", () => {
    const text = `${Array.from({ length: 64 }, () => "a").join(" ")} ${"b".repeat(272)} extra`;
    expect(text.length).toBeGreaterThan(BIO_MAX_CHARS);

    const capped = capBio(text);

    expect(capped.length).toBeLessThanOrEqual(BIO_MAX_CHARS);
  });

  it("never exceeds the character cap", () => {
    const sentence = "Extraordinarily complicated manufacturing automation systems.";
    const bio = Array.from({ length: 12 }, () => sentence).join(" ");

    const capped = capBio(bio);

    expect(bio.length).toBeGreaterThan(BIO_MAX_CHARS);
    expect(capped.length).toBeLessThanOrEqual(BIO_MAX_CHARS);
    expect(capped.endsWith(".") || capped.endsWith("…")).toBe(true);
  });

  it("cuts an unbroken tail at a word boundary", () => {
    const bio = `${"a".repeat(100)} ${"b".repeat(500)}`;

    const capped = capBio(bio);

    expect(capped.length).toBeLessThanOrEqual(BIO_MAX_CHARS);
    expect(capped.endsWith("…")).toBe(true);
  });
});

describe("extractThreeSentences length", () => {
  it("leaves an over-limit bio intact so the pipeline can condense it", () => {
    const raw =
      "Acme Robotics designs, manufactures, and services warehouse automation systems for mid-sized manufacturers across North America, including regional logistics operators that need reliable automated storage, retrieval, and conveyor equipment. Its customers include regional logistics operators that need reliable automated storage, retrieval, and conveyor equipment across several facilities and distribution centers. The company raised a seed round in 2025 and plans to expand its manufacturing and deployment operations into Europe while it grows the customer base and the engineering team.";

    const bio = extractThreeSentences(raw, raw);

    expect(bio).toBe(raw);
    expect(bioFitsLimits(bio ?? "")).toBe(false);
  });
});
