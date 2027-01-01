import { describe, expect, it } from "vitest";

import {
  appendStepMemory,
  removeStepMemory,
  rememberCustomContent,
  restoreCustomContent,
  stepModeOf,
  switchStepMode,
  type StepCustomContent,
  type StepModeMemory,
} from "./step-mode-memory";
import type { StepEditorValue } from "./steps";

const TEMPLATE_ID = "11111111-1111-4111-8111-111111111111";

function step(
  position: number,
  overrides: Partial<StepEditorValue> = {},
): StepEditorValue {
  return {
    position,
    template_id: null,
    subject_override: null,
    body_override: null,
    days_after_previous: position === 0 ? 0 : 3,
    ...overrides,
  };
}

function customStep(
  position: number,
  subject: string | null = "My subject",
  body: string | null = "<p>My body</p>",
): StepEditorValue {
  return step(position, { subject_override: subject, body_override: body });
}

function templateStep(
  position: number,
  overrides: Partial<StepEditorValue> = {},
): StepEditorValue {
  return step(position, { template_id: TEMPLATE_ID, ...overrides });
}

function content(subject: string | null, body: string | null): StepCustomContent {
  return { subject_override: subject, body_override: body };
}

describe("stepModeOf", () => {
  it("is custom without a template and template with one", () => {
    expect(stepModeOf(step(0))).toBe("custom");
    expect(stepModeOf(templateStep(0))).toBe("template");
  });
});

describe("rememberCustomContent and restoreCustomContent", () => {
  it("remembers custom content at its position and leaves others empty", () => {
    const memory = rememberCustomContent([], 1, customStep(1));

    expect(restoreCustomContent(memory, 1)).toEqual(
      content("My subject", "<p>My body</p>"),
    );
    expect(restoreCustomContent(memory, 0)).toEqual(content(null, null));
    expect(restoreCustomContent(memory, 7)).toEqual(content(null, null));
  });

  it("remembers blank custom content as nulls", () => {
    const memory = rememberCustomContent(
      [],
      0,
      customStep(0, null, null),
    );

    expect(restoreCustomContent(memory, 0)).toEqual(content(null, null));
  });

  it("pads a shorter memory into position alignment", () => {
    const memory = rememberCustomContent([], 2, customStep(2, "Third", "<p>3</p>"));

    expect(memory).toHaveLength(3);
    expect(memory[0]).toBeNull();
    expect(memory[1]).toBeNull();
  });
});

describe("switchStepMode", () => {
  it("Custom → Template remembers custom text and clears the overrides", () => {
    const custom = customStep(0);
    const result = switchStepMode([], custom, 0, "template", TEMPLATE_ID);

    expect(result).not.toBeNull();
    expect(result?.patch).toEqual({
      template_id: TEMPLATE_ID,
      subject_override: null,
      body_override: null,
    });
    expect(restoreCustomContent(result?.memory ?? [], 0)).toEqual(
      content("My subject", "<p>My body</p>"),
    );
  });

  it("is a no-op when switching to Template with no template available", () => {
    const result = switchStepMode([], customStep(0), 0, "template", null);

    expect(result).toBeNull();
  });

  it("Template → Custom restores the remembered custom text, not the template", () => {
    const memory = rememberCustomContent([], 0, customStep(0));
    const editedTemplate = templateStep(0, {
      subject_override: "Template edit",
      body_override: "<p>Template edit</p>",
    });

    const result = switchStepMode(memory, editedTemplate, 0, "custom", null);

    expect(result?.patch).toEqual({
      template_id: null,
      subject_override: "My subject",
      body_override: "<p>My body</p>",
    });
    expect(result?.memory[0]).toMatchObject({
      subject_override: "My subject",
      template: { subject_override: "Template edit" },
    });

    const back = switchStepMode(
      result!.memory,
      { ...editedTemplate, ...result!.patch },
      0,
      "template",
      "another-template",
    );
    expect(back?.patch).toEqual({
      template_id: editedTemplate.template_id,
      subject_override: "Template edit",
      body_override: "<p>Template edit</p>",
    });
  });

  it("Template → Custom restores nulls when nothing was remembered", () => {
    const result = switchStepMode([], templateStep(0), 0, "custom", null);

    expect(result?.patch).toEqual({
      template_id: null,
      subject_override: null,
      body_override: null,
    });
  });

  it("treats clicking the already-active mode as a no-op", () => {
    const memory: StepModeMemory = [content("Mine", "<p>Mine</p>")];

    expect(switchStepMode(memory, customStep(0), 0, "custom", null)).toBeNull();
    expect(switchStepMode(memory, templateStep(0), 0, "template", null)).toBeNull();
  });

  it("does not mutate the incoming memory", () => {
    const memory: StepModeMemory = [content("A", "<p>A</p>")];
    const frozen = JSON.stringify(memory);

    switchStepMode(memory, customStep(1), 1, "template", TEMPLATE_ID);
    switchStepMode(memory, customStep(0), 0, "template", TEMPLATE_ID);

    expect(JSON.stringify(memory)).toBe(frozen);
  });
});

describe("appendStepMemory", () => {
  it("appends an empty slot and keeps existing entries in place", () => {
    const memory: StepModeMemory = [
      content("A", "<p>A</p>"),
      content("B", "<p>B</p>"),
    ];

    const next = appendStepMemory(memory, 2);

    expect(next).toEqual([
      content("A", "<p>A</p>"),
      content("B", "<p>B</p>"),
      null,
    ]);
  });

  it("pads a memory that started shorter than the step list", () => {
    const next = appendStepMemory([], 2);

    expect(next).toEqual([null, null, null]);
  });
});

describe("removeStepMemory", () => {
  const memory: StepModeMemory = [
    content("A", "<p>A</p>"),
    content("B", "<p>B</p>"),
    content("C", "<p>C</p>"),
  ];

  it("removes a follow-up and shifts later content down", () => {
    const next = removeStepMemory(memory, 1, 3);

    expect(next).toEqual([content("A", "<p>A</p>"), content("C", "<p>C</p>")]);
    // The step formerly at position 2 is now position 1.
    expect(restoreCustomContent(next, 1)).toEqual(content("C", "<p>C</p>"));
  });

  it("never removes the opener", () => {
    expect(removeStepMemory(memory, 0, 3)).toEqual(memory);
  });

  it("ignores out-of-range positions", () => {
    expect(removeStepMemory(memory, 3, 3)).toEqual(memory);
    expect(removeStepMemory(memory, -1, 3)).toEqual(memory);
  });

  it("stays aligned after an add then remove", () => {
    const added = appendStepMemory([content("A", "<p>A</p>")], 1);
    expect(added).toEqual([content("A", "<p>A</p>"), null]);

    const removed = removeStepMemory(added, 1, 2);
    expect(removed).toEqual([content("A", "<p>A</p>")]);
  });
});
