/**
 * Pure helpers for per-recipient step overrides. Client-safe.
 *
 * Overrides are keyed by step position (not step id) so they survive the
 * wizard replacing every `sequence_steps` row on each save of the Email
 * content stage. Positions only shift when a follow-up is removed, which the
 * step replacement cleans up.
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
