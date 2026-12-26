import { describe, expect, it } from "vitest";

import {
  appendFollowUp,
  blankStep,
  DEFAULT_FOLLOW_UP_DAYS,
  normalizeStep,
  removeFollowUp,
  validateSteps,
  type StepEditorValue,
} from "./steps";

function templateStep(
  position: number,
  templateId = "11111111-1111-4111-8111-111111111111",
): StepEditorValue {
  return {
    position,
    template_id: templateId,
    subject_override: null,
    body_override: null,
    days_after_previous: position === 0 ? 0 : 2,
  };
}

function customStep(position: number): StepEditorValue {
  return {
    position,
    template_id: null,
    subject_override: "Hello",
    body_override: "<p>Body</p>",
    days_after_previous: position === 0 ? 0 : 2,
  };
}

describe("blankStep", () => {
  it("makes the opener wait 0 days and follow-ups the default", () => {
    expect(blankStep(0).days_after_previous).toBe(0);
    expect(blankStep(1).days_after_previous).toBe(DEFAULT_FOLLOW_UP_DAYS);
    expect(blankStep(1).template_id).toBeNull();
  });
});

describe("normalizeStep", () => {
  it("renumbers, trims, and turns blanks into null", () => {
    const step = normalizeStep(
      {
        position: 9,
        template_id: null,
        subject_override: "  Hi there  ",
        body_override: "   ",
        days_after_previous: 2,
      },
      1,
    );

    expect(step).toEqual({
      position: 1,
      template_id: null,
      subject_override: "Hi there",
      body_override: null,
      days_after_previous: 2,
    });
  });

  it("keeps trimmed per-step overrides in template mode", () => {
    const step = normalizeStep(
      {
        ...templateStep(0),
        subject_override: "  Custom  ",
        body_override: " <p>Custom</p> ",
      },
      0,
    );

    expect(step.template_id).toBe("11111111-1111-4111-8111-111111111111");
    expect(step.subject_override).toBe("Custom");
    expect(step.body_override).toBe("<p>Custom</p>");
  });

  it("turns blank template overrides into null", () => {
    const step = normalizeStep(
      {
        ...templateStep(0),
        subject_override: "   ",
        body_override: "",
      },
      0,
    );

    expect(step.subject_override).toBeNull();
    expect(step.body_override).toBeNull();
  });
});

describe("appendFollowUp and removeFollowUp", () => {
  it("appends a blank follow-up and renumbers", () => {
    const steps = appendFollowUp([templateStep(0, "a")]);

    expect(steps).toHaveLength(2);
    expect(steps[1]?.position).toBe(1);
    expect(steps[1]?.days_after_previous).toBe(DEFAULT_FOLLOW_UP_DAYS);
  });

  it("removes the last follow-up by default", () => {
    const steps = removeFollowUp([
      templateStep(0),
      templateStep(1),
      templateStep(2),
    ]);

    expect(steps).toHaveLength(2);
    expect(steps.map((step) => step.position)).toEqual([0, 1]);
  });

  it("never removes the opener", () => {
    const steps = removeFollowUp([templateStep(0), templateStep(1)], 0);
    expect(steps).toHaveLength(2);
  });
});

describe("validateSteps", () => {
  it("accepts a template opener and renumbers it", () => {
    const result = validateSteps([templateStep(0)]);

    expect(result.ok).toBe(true);
    if (result.ok) expect(result.steps[0]?.position).toBe(0);
  });

  it("accepts a custom opener with subject and body content", () => {
    expect(validateSteps([customStep(0)]).ok).toBe(true);
  });

  it("checks the template's subject on the opener", () => {
    const templateId = "11111111-1111-4111-8111-111111111111";

    const withSubject = validateSteps(
      [templateStep(0)],
      new Map([[templateId, "Quick question"]]),
    );
    expect(withSubject.ok).toBe(true);

    const withoutSubject = validateSteps(
      [templateStep(0)],
      new Map([[templateId, null]]),
    );
    expect(withoutSubject.ok).toBe(false);
    if (!withoutSubject.ok) {
      expect(withoutSubject.errors).toContain(
        "The opener needs a subject. Choose a template with a subject or write one.",
      );
    }
  });

  it("accepts a written subject over a subjectless template opener", () => {
    const templateId = "11111111-1111-4111-8111-111111111111";

    const result = validateSteps(
      [{ ...templateStep(0), subject_override: "Hi there" }],
      new Map([[templateId, null]]),
    );
    expect(result.ok).toBe(true);
  });

  it("accepts a subjectless template as a follow-up", () => {
    const openerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const followUpId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    const result = validateSteps(
      [templateStep(0, openerId), templateStep(1, followUpId)],
      new Map([
        [openerId, "Quick question"],
        [followUpId, null],
      ]),
    );
    expect(result.ok).toBe(true);
  });

  it("skips the template-subject rule without template data", () => {
    expect(validateSteps([templateStep(0)]).ok).toBe(true);
  });

  it("accepts a template step with per-step overrides", () => {
    const result = validateSteps([
      {
        ...templateStep(0),
        subject_override: "Edited subject",
        body_override: "<p>Edited body</p>",
      },
    ]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.steps[0]?.template_id).toBe(
        "11111111-1111-4111-8111-111111111111",
      );
      expect(result.steps[0]?.subject_override).toBe("Edited subject");
      expect(result.steps[0]?.body_override).toBe("<p>Edited body</p>");
    }
  });

  it("rejects a non-zero opener delay", () => {
    const result = validateSteps([
      { ...templateStep(0), days_after_previous: 1 },
    ]);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContain(
        "The opener must send 0 days after the previous step.",
      );
    }
  });

  it("rejects non-contiguous positions", () => {
    const result = validateSteps([templateStep(0), templateStep(2)]);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContain(
        "Steps must be numbered consecutively from 0.",
      );
    }
  });

  it("requires a custom opener subject and a body with content", () => {
    const result = validateSteps([
      {
        position: 0,
        template_id: null,
        subject_override: "",
        body_override: "<p></p>",
        days_after_previous: 0,
      },
    ]);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContain("The opener needs a custom subject.");
      expect(result.errors).toContain("Step 1 needs a template or a custom body.");
    }
  });

  it("allows a blank follow-up subject when it has a body", () => {
    const result = validateSteps([
      customStep(0),
      {
        position: 1,
        template_id: null,
        subject_override: "   ",
        body_override: "<p>Following up</p>",
        days_after_previous: 3,
      },
    ]);

    expect(result.ok).toBe(true);
  });

  it("still requires a custom follow-up body", () => {
    const result = validateSteps([
      customStep(0),
      {
        position: 1,
        template_id: null,
        subject_override: "",
        body_override: "<p></p>",
        days_after_previous: 3,
      },
    ]);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContain("Step 2 needs a template or a custom body.");
    }
  });

  it("rejects more than one intro and three follow-ups", () => {
    const steps = Array.from({ length: 5 }, (_, index) =>
      templateStep(index),
    );
    const result = validateSteps(steps);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors).toContain("Use one intro and up to 3 follow-ups.");
  });

  it("normalizes the successful result", () => {
    const custom = {
      ...customStep(0),
      subject_override: "  Hi  ",
      body_override: "  <p>Body</p>  ",
    };
    const result = validateSteps([custom]);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.steps[0]?.subject_override).toBe("Hi");
      expect(result.steps[0]?.body_override).toBe("<p>Body</p>");
    }
  });
});
