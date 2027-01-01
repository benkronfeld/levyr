/**
 * Pure, client-only memory of each step's own custom content for the wizard's
 * Email content stage. A step is either template mode (`template_id` set) or
 * custom mode (no template). Switching Custom → Template remembers the step's
 * custom text, and Template → Custom restores exactly that text instead of
 * copying the template's content into the composer. The memory is never
 * persisted; it lives in a component ref and mirrors step positions.
 *
 * A `null` entry (or a missing one) means nothing was ever remembered for
 * that position, so restoring it yields null overrides.
 */

import type { StepEditorValue } from "./steps";

export type StepMode = "template" | "custom";

/** A step's own custom subject/body, remembered while it is in template mode. */
export interface StepCustomContent {
  subject_override: string | null;
  body_override: string | null;
}

/** The template and the edits on it, remembered while the step is custom. */
export interface StepTemplateContent extends StepCustomContent {
  template_id: string;
}

export interface StepMemoryEntry extends StepCustomContent {
  template?: StepTemplateContent;
}

/** One entry per step position; `null` means "never remembered". */
export type StepModeMemory = readonly (StepMemoryEntry | null)[];

export interface StepModeSwitch {
  memory: StepModeMemory;
  patch: Partial<StepEditorValue>;
}

/** The mode currently implied by a step's template id. */
export function stepModeOf(
  step: Pick<StepEditorValue, "template_id">,
): StepMode {
  return step.template_id === null ? "custom" : "template";
}

function padMemory(
  memory: StepModeMemory,
  length: number,
): (StepMemoryEntry | null)[] {
  const next = memory.slice();
  while (next.length < length) next.push(null);
  return next;
}

/**
 * Remembers a step's current custom subject/body at its position. Called when
 * a Custom step switches to Template; template-mode edits are kept apart.
 */
export function rememberCustomContent(
  memory: StepModeMemory,
  position: number,
  step: Pick<StepEditorValue, "subject_override" | "body_override">,
): StepModeMemory {
  if (!Number.isInteger(position) || position < 0) return memory;

  const next = padMemory(memory, position + 1);
  next[position] = {
    ...next[position],
    subject_override: step.subject_override,
    body_override: step.body_override,
  };
  return next;
}

/** The remembered custom content for a position, or nulls when absent. */
export function restoreCustomContent(
  memory: StepModeMemory,
  position: number,
): StepCustomContent {
  const remembered =
    Number.isInteger(position) && position >= 0 ? memory[position] : null;

  return {
    subject_override: remembered?.subject_override ?? null,
    body_override: remembered?.body_override ?? null,
  };
}

/**
 * Computes the memory and step patch for a mode switch. Returns `null` when
 * the change is a no-op: clicking the already-active mode, or switching to
 * Template with no template to select.
 */
export function switchStepMode(
  memory: StepModeMemory,
  step: StepEditorValue,
  position: number,
  nextMode: StepMode,
  fallbackTemplateId: string | null,
): StepModeSwitch | null {
  if (stepModeOf(step) === nextMode) return null;

  if (nextMode === "template") {
    const previous = memory[position]?.template;
    const templateId =
      step.template_id ?? previous?.template_id ?? fallbackTemplateId;
    if (templateId === null) return null;

    return {
      memory: rememberCustomContent(memory, position, step),
      patch: {
        template_id: templateId,
        subject_override: previous?.subject_override ?? null,
        body_override: previous?.body_override ?? null,
      },
    };
  }

  const remembered = restoreCustomContent(memory, position);
  const next = padMemory(memory, position + 1);
  if (step.template_id !== null) {
    next[position] = {
      subject_override: remembered.subject_override,
      body_override: remembered.body_override,
      template: {
        template_id: step.template_id,
        subject_override: step.subject_override,
        body_override: step.body_override,
      },
    };
  }

  return {
    memory: next,
    patch: {
      template_id: null,
      subject_override: remembered.subject_override,
      body_override: remembered.body_override,
    },
  };
}

/**
 * Appends an empty slot when a follow-up is added. `stepCount` is the number
 * of steps before the addition, so a memory that started shorter than the
 * step list is padded into alignment first.
 */
export function appendStepMemory(
  memory: StepModeMemory,
  stepCount: number,
): StepModeMemory {
  const next = padMemory(memory, Math.max(stepCount, 0));
  next.push(null);
  return next;
}

/**
 * Removes a deleted step's slot and shifts later entries down, matching
 * `removeFollowUp`. Removing the opener (position 0) and out-of-range
 * positions are no-ops, so the memory stays aligned with the step list.
 */
export function removeStepMemory(
  memory: StepModeMemory,
  position: number,
  stepCount: number,
): StepModeMemory {
  const next = padMemory(memory, Math.max(stepCount, 0));
  if (!Number.isInteger(position) || position <= 0 || position >= stepCount) {
    return next;
  }

  next.splice(position, 1);
  return next;
}
