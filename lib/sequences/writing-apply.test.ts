import { describe, expect, it } from "vitest";

import { buildStepOverridePatch } from "./writing-apply";

const TEMPLATE_TARGET = {
  mode: "template" as const,
  templateSubject: "Quick question",
  templateBody: "<p>Hi there.</p>",
};

const CUSTOM_TARGET = {
  mode: "custom" as const,
  templateSubject: null,
  templateBody: null,
};

describe("buildStepOverridePatch", () => {
  it("returns nothing for an empty patch", () => {
    expect(buildStepOverridePatch(TEMPLATE_TARGET, {})).toEqual({});
  });

  it("turns a changed template subject into an override", () => {
    expect(
      buildStepOverridePatch(TEMPLATE_TARGET, { subject: "A better question" }),
    ).toEqual({ subject_override: "A better question" });
  });

  it("collapses a subject that equals the template back to inherit", () => {
    expect(
      buildStepOverridePatch(TEMPLATE_TARGET, { subject: " Quick question " }),
    ).toEqual({ subject_override: null });
  });

  it("stores a subject when the template has none", () => {
    expect(
      buildStepOverridePatch(
        { ...TEMPLATE_TARGET, templateSubject: null },
        { subject: "New subject" },
      ),
    ).toEqual({ subject_override: "New subject" });
  });

  it("only writes the fields present in the patch", () => {
    const next = buildStepOverridePatch(TEMPLATE_TARGET, {
      body: "<p>Hello there.</p>",
    });

    expect(next).toEqual({ body_override: "<p>Hello there.</p>" });
    expect(next).not.toHaveProperty("subject_override");
  });

  it("collapses a body equal to the template (ignoring tag whitespace)", () => {
    expect(
      buildStepOverridePatch(
        {
          ...TEMPLATE_TARGET,
          templateBody: "<p>Hi</p><p>There</p>",
        },
        { body: "<p>Hi</p>\n<p>There</p>" },
      ),
    ).toEqual({ body_override: null });
  });

  it("keeps a changed template body", () => {
    expect(
      buildStepOverridePatch(TEMPLATE_TARGET, { body: "<p>Hello there.</p>" }),
    ).toEqual({ body_override: "<p>Hello there.</p>" });
  });

  it("maps custom content, keeping blank and empty values as null", () => {
    expect(
      buildStepOverridePatch(CUSTOM_TARGET, { subject: "Hello" }),
    ).toEqual({ subject_override: "Hello" });
    expect(buildStepOverridePatch(CUSTOM_TARGET, { subject: "   " })).toEqual({
      subject_override: null,
    });
    expect(
      buildStepOverridePatch(CUSTOM_TARGET, { body: "<p></p>" }),
    ).toEqual({ body_override: null });
    expect(
      buildStepOverridePatch(CUSTOM_TARGET, { body: "<p>Hello.</p>" }),
    ).toEqual({ body_override: "<p>Hello.</p>" });
  });
});
