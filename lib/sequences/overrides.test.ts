import { describe, expect, it } from "vitest";

import {
  blankOverride,
  overrideBodyForSave,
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
  it("stores null when the draft still equals the base render", () => {
    expect(
      overrideSubjectForSave({
        baseSubject: "Re: Intro",
        draftSubject: "Re: Intro",
      }),
    ).toBeNull();
  });

  it("saves a subject that differs from the base", () => {
    expect(
      overrideSubjectForSave({
        baseSubject: "Re: Intro",
        draftSubject: "A new thread",
      }),
    ).toBe("A new thread");
  });

  it("compares a trimmed draft to the base", () => {
    expect(
      overrideSubjectForSave({
        baseSubject: "Intro",
        draftSubject: "  Intro  ",
      }),
    ).toBeNull();
  });

  it("saves a real edit to a step that has its own subject", () => {
    expect(
      overrideSubjectForSave({
        baseSubject: "Intro",
        draftSubject: " Short intro",
      }),
    ).toBe("Short intro");
  });

  it("treats a blank draft as no override", () => {
    expect(
      overrideSubjectForSave({
        baseSubject: "Intro",
        draftSubject: "   ",
      }),
    ).toBeNull();
  });

  it("keeps the draft when the step has no base render", () => {
    expect(
      overrideSubjectForSave({
        baseSubject: "",
        draftSubject: "Repair subject",
      }),
    ).toBe("Repair subject");
  });
});

describe("overrideBodyForSave", () => {
  it("stores null when the body still equals the base render", () => {
    expect(
      overrideBodyForSave({
        baseHtml: "<p>Hello</p>",
        draftBody: "<p>Hello</p>",
      }),
    ).toBeNull();
  });

  it("saves a changed body", () => {
    expect(
      overrideBodyForSave({
        baseHtml: "<p>Hello</p>",
        draftBody: "<p>Hello there</p>",
      }),
    ).toBe("<p>Hello there</p>");
  });

  it("treats an emptied composer as no override", () => {
    expect(
      overrideBodyForSave({
        baseHtml: "<p>Hello</p>",
        draftBody: "<p></p>",
      }),
    ).toBeNull();
  });

  it("keeps an image-only body that differs", () => {
    const body = '<p><img src="https://example.com/a.png"></p>';
    expect(
      overrideBodyForSave({ baseHtml: "<p>Hello</p>", draftBody: body }),
    ).toBe(body);
  });

  it("keeps the draft when the step has no base render", () => {
    expect(
      overrideBodyForSave({
        baseHtml: "",
        draftBody: "<p>Repair body</p>",
      }),
    ).toBe("<p>Repair body</p>");
  });
});
