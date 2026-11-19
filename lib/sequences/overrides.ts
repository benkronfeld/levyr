/**
 * Pure helpers for per-recipient step overrides. Client-safe.
 *
 * Overrides are keyed by step position (not step id) so they survive the
 * wizard replacing every `sequence_steps` row on each save of the Email
 * content stage. Positions shift when a follow-up is removed, which the step
 * replacement remaps (`remap_sequence_step_overrides`).
 */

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
 * The subject to store for a per-recipient edit. A follow-up with no subject of
 * its own previews the inherited subject; leaving that value untouched must not
 * convert the threaded reply into a new conversation, so it stores null.
 * Writing a different subject is an explicit request for a new thread.
 */
export function overrideSubjectForSave(input: {
  hasSubjectSource: boolean;
  previewSubject: string;
  draftSubject: string;
}): string | null {
  const draft = blankOverride(input.draftSubject);
  if (draft === null) return null;
  if (!input.hasSubjectSource && draft === input.previewSubject.trim()) {
    return null;
  }
  return draft;
}
