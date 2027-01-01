/**
 * Pure step-editor helpers for the wizard's Email content stage. Client-safe.
 *
 * A step is either template mode (`template_id` set) or custom mode (no
 * template). A template step may also carry subject/body overrides: the
 * composer prefills it with the template's content and any edit is saved as a
 * per-step override, which the send renderer prefers over the template.
 */

import {
  FOLLOW_UP_LIMIT_MESSAGE,
  SEQUENCE_MAX_STEPS,
} from "@/lib/sequences/schema";
import { hasTemplateBodyContent } from "@/lib/templates/body";

export interface StepEditorValue {
  position: number;
  template_id: string | null;
  subject_override: string | null;
  body_override: string | null;
  days_after_previous: number;
}

/** Default wait for a newly added follow-up, in days. */
export const DEFAULT_FOLLOW_UP_DAYS = 3;

function blank(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/** A new empty step: the opener waits 0 days, follow-ups wait three. */
export function blankStep(position: number): StepEditorValue {
  return {
    position,
    template_id: null,
    subject_override: null,
    body_override: null,
    days_after_previous: position === 0 ? 0 : DEFAULT_FOLLOW_UP_DAYS,
  };
}

/** Trims fields and turns blank strings into null. */
export function normalizeStep(
  step: StepEditorValue,
  position: number,
): StepEditorValue {
  return {
    position,
    template_id: blank(step.template_id),
    subject_override: blank(step.subject_override),
    body_override: blank(step.body_override),
    days_after_previous: step.days_after_previous,
  };
}

/** Normalizes every step and renumbers positions from array order. */
export function normalizeSteps(
  steps: readonly StepEditorValue[],
): StepEditorValue[] {
  return steps.map((step, index) => normalizeStep(step, index));
}

/** Appends a blank follow-up and renumbers. */
export function appendFollowUp(
  steps: readonly StepEditorValue[],
): StepEditorValue[] {
  const next = normalizeSteps(steps);
  next.push(blankStep(next.length));
  return next;
}

/**
 * Removes a follow-up (never the opener) and renumbers. Defaults to the last
 * follow-up; a position of 0 or an out-of-range value is a no-op.
 */
export function removeFollowUp(
  steps: readonly StepEditorValue[],
  position?: number,
): StepEditorValue[] {
  const next = normalizeSteps(steps);
  const target = position ?? next.length - 1;
  if (target <= 0 || target >= next.length) return next;

  next.splice(target, 1);
  return normalizeSteps(next);
}

export type StepsValidationResult =
  | { ok: true; steps: StepEditorValue[] }
  | { ok: false; errors: string[] };

const MAX_DAYS = 30;

/**
 * Validates the editor's steps with the same rules as `sequenceStepsSchema`:
 * 1-4 steps, positions contiguous from 0, opener days 0, non-negative whole
 * days, and either a template id or a custom body with content. The opener
 * also needs a subject; a follow-up may leave it blank to reply in the
 * previous thread.
 *
 * `templateSubjects` maps template id to subject so a template-backed opener
 * can be checked too. Omit it when the caller has no template data; the
 * template-subject rule is then skipped.
 */
export function validateSteps(
  steps: readonly StepEditorValue[],
  templateSubjects?: ReadonlyMap<string, string | null>,
): StepsValidationResult {
  const errors: string[] = [];

  if (steps.length === 0) errors.push("Add at least one step.");
  if (steps.length > SEQUENCE_MAX_STEPS) errors.push(FOLLOW_UP_LIMIT_MESSAGE);

  steps.forEach((step, index) => {
    const label = `Step ${index + 1}`;

    if (step.position !== index) {
      errors.push("Steps must be numbered consecutively from 0.");
    }

    if (
      !Number.isInteger(step.days_after_previous) ||
      step.days_after_previous < 0
    ) {
      errors.push(`${label} needs a whole number of days, 0 or more.`);
    } else if (step.days_after_previous > MAX_DAYS) {
      errors.push(`${label} must wait ${MAX_DAYS} days or fewer.`);
    }

    if (index > 0 && step.days_after_previous === 0) {
      errors.push(`${label} must wait at least 1 day.`);
    }

    if (index === 0 && step.days_after_previous !== 0) {
      errors.push("The opener must send 0 days after the previous step.");
    }

    const templateId = blank(step.template_id);
    if (templateId !== null) {
      const templateSubject =
        templateSubjects === undefined
          ? null
          : blank(templateSubjects.get(templateId) ?? null);

      if (
        index === 0 &&
        templateSubjects !== undefined &&
        templateSubject === null &&
        blank(step.subject_override) === null
      ) {
        errors.push(
          "The opener needs a subject. Choose a template with a subject or write one.",
        );
      }
      return;
    }

    const subject = blank(step.subject_override);
    const body = blank(step.body_override);
    // A follow-up may leave the subject blank to reply in the previous thread;
    // the opener must always supply one.
    if (index === 0 && subject === null) {
      errors.push("The opener needs a custom subject.");
    }
    if (body === null || !hasTemplateBodyContent(body)) {
      errors.push(`${label} needs a template or a custom body.`);
    }
  });

  if (errors.length > 0) return { ok: false, errors };

  return { ok: true, steps: normalizeSteps(steps) };
}
