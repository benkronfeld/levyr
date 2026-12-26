/**
 * Pure helpers for per-recipient step overrides. Client-safe.
 *
 * Overrides are keyed by step position (not step id) so they survive the
 * wizard replacing every `sequence_steps` row on each save of the Email
 * content stage. Positions shift when a follow-up is removed, which the step
 * replacement remaps (`remap_sequence_step_overrides`).
 */

import { toEditorHtml } from "@/lib/email/gmail";
import { hasTemplateBodyContent } from "@/lib/templates/body";

export interface StepOverrideValue {
  subject: string | null;
  body: string | null;
}

/** Stable map key for one recipient's override of one step. */
export function overrideKey(stepPosition: number, leadId: string): string {
  return `${stepPosition}:${leadId}`;
}

/** Trims a field and treats a blank string as absent. */
export function blankOverride(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

/**
 * The subject to store for a per-recipient edit. `baseSubject` is what the step
 * renders without this recipient's override, so leaving that value untouched
 * stores null and keeps inheriting — including a blank-subject follow-up, whose
 * inherited subject must not be frozen into a new conversation. Only a real
 * difference becomes an override.
 */
export function overrideSubjectForSave(input: {
  baseSubject: string;
  draftSubject: string;
}): string | null {
  const draft = blankOverride(input.draftSubject);
  if (draft === null) return null;
  // An empty base means the step does not render without this recipient's
  // override; keep the draft rather than dropping the repair.
  if (input.baseSubject.trim() === "") return draft;
  return draft === input.baseSubject.trim() ? null : draft;
}

/**
 * The body to store for a per-recipient edit, by the same rule: no visible
 * content or an unchanged base render stores null, so editing only the subject
 * does not freeze the body (and vice versa).
 */
export function overrideBodyForSave(input: {
  baseHtml: string;
  draftBody: string;
}): string | null {
  if (!hasTemplateBodyContent(input.draftBody)) return null;
  // As for the subject: no base render means this override is the repair.
  if (input.baseHtml === "") return input.draftBody;
  // The editor rewrites older `<p>` markup into lines; compare what would send.
  return toEditorHtml(input.draftBody) === toEditorHtml(input.baseHtml)
    ? null
    : input.draftBody;
}
