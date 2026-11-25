import { describe, expect, it } from "vitest";

import {
  inheritedSubjectForStep,
  renderPreviewBase,
} from "./preview-base";

const LEAD = {
  full_name: "Jane Doe",
  company: "Acme Robotics",
  job_title: "Founder",
};

describe("inheritedSubjectForStep", () => {
  it("uses the step's own subject when it has one", () => {
    expect(
      inheritedSubjectForStep({
        templateSubject: "Intro",
        stepSubjectOverride: null,
        previousSubject: "Earlier",
      }),
    ).toBe("Intro");
    expect(
      inheritedSubjectForStep({
        templateSubject: null,
        stepSubjectOverride: "Step subject",
        previousSubject: "Earlier",
      }),
    ).toBe("Step subject");
  });

  it("inherits the previous subject on a subjectless follow-up", () => {
    expect(
      inheritedSubjectForStep({
        templateSubject: null,
        stepSubjectOverride: null,
        previousSubject: "Re: Intro",
      }),
    ).toBe("Re: Intro");
  });

  it("is unaffected by a recipient override (not an input)", () => {
    const anchor = inheritedSubjectForStep({
      templateSubject: null,
      stepSubjectOverride: null,
      previousSubject: "Re: Intro",
    });
    const base = renderPreviewBase({
      subject: anchor,
      bodyHtml: "<p>Hi {{full_name}}</p>",
      lead: LEAD,
      subjectOverride: null,
      bodyOverride: null,
    });

    expect(base.subject).toBe("Re: Intro");
    expect(base.html).toContain("Jane Doe");
  });
});

describe("renderPreviewBase", () => {
  it("renders the step without a recipient override", () => {
    const base = renderPreviewBase({
      subject: "Hello {{company}}",
      bodyHtml: "<p>Hi {{full_name}}</p>",
      lead: LEAD,
      subjectOverride: null,
      bodyOverride: null,
    });

    expect(base.subject).toBe("Hello Acme Robotics");
    expect(base.html).toContain("Jane Doe");
  });

  it("keeps the body base when only the subject has no source", () => {
    const base = renderPreviewBase({
      subject: null,
      bodyHtml: "<p>Hi {{full_name}}</p>",
      lead: LEAD,
      subjectOverride: null,
      bodyOverride: null,
    });

    expect(base.subject).toBe("");
    expect(base.html).toContain("Jane Doe");
  });

  it("keeps the subject base when only the body has no source", () => {
    const base = renderPreviewBase({
      subject: "Intro",
      bodyHtml: null,
      lead: LEAD,
      subjectOverride: null,
      bodyOverride: null,
    });

    expect(base.subject).toBe("Intro");
    expect(base.html).toBe("");
  });

  it("returns no base for either field when neither can render", () => {
    const base = renderPreviewBase({
      subject: null,
      bodyHtml: null,
      lead: LEAD,
      subjectOverride: null,
      bodyOverride: null,
    });

    expect(base).toEqual({ subject: "", html: "" });
  });

  it("uses the step overrides as the base", () => {
    const base = renderPreviewBase({
      subject: null,
      bodyHtml: null,
      lead: LEAD,
      subjectOverride: "Step subject",
      bodyOverride: "<p>Step body</p>",
    });

    expect(base.subject).toBe("Step subject");
    expect(base.html).toContain("Step body");
  });
});
