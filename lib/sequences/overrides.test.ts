import { describe, expect, it } from "vitest";

import {
  blankOverride,
  overrideKey,
  overrideSubjectForSave,
} from "./overrides";

describe("overrideKey", () => {
  it("combines the step position and lead id", () => {
    expect(overrideKey(2, "lead-1")).toBe("2:lead-1");
  });

  it("distinguishes the same lead at different steps", () => {
    expect(overrideKey(0, "lead-1")).not.toBe(overrideKey(1, "lead-1"));
  });
});

describe("blankOverride", () => {
  it("trims a value", () => {
    expect(blankOverride("  hello ")).toBe("hello");
  });

  it("treats blank and nullish values as absent", () => {
    expect(blankOverride("   ")).toBeNull();
    expect(blankOverride("")).toBeNull();
    expect(blankOverride(null)).toBeNull();
    expect(blankOverride(undefined)).toBeNull();
  });
});

describe("overrideSubjectForSave", () => {
  it("keeps an untouched inherited subject out of the override", () => {
    expect(
      overrideSubjectForSave({
        hasSubjectSource: false,
        previewSubject: "Re: Intro",
        draftSubject: "Re: Intro",
      }),
    ).toBeNull();
  });

  it("saves a changed subject on a subjectless follow-up", () => {
    expect(
      overrideSubjectForSave({
        hasSubjectSource: false,
        previewSubject: "Re: Intro",
        draftSubject: "A new thread",
      }),
    ).toBe("A new thread");
  });

  it("saves the subject when the step supplies one", () => {
    expect(
      overrideSubjectForSave({
        hasSubjectSource: true,
        previewSubject: "Intro",
        draftSubject: "  Intro  ",
      }),
    ).toBe("Intro");
  });

  it("treats a blank draft as no override", () => {
    expect(
      overrideSubjectForSave({
        hasSubjectSource: true,
        previewSubject: "Intro",
        draftSubject: "   ",
      }),
    ).toBeNull();
  });
});
