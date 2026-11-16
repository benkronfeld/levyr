/**
 * Client-safe helpers shared by the sequence wizard stages: response readers,
 * formatting, and local validation. No server-only imports.
 */

import {
  SEQUENCE_CATEGORY_MAX,
  SEQUENCE_NAME_MAX,
} from "@/lib/sequences/schema";
import type {
  AudienceClassification,
  AudienceEntry,
  AudienceBucket,
  SequencePreview,
} from "@/lib/sequences/types";

export type WizardStage = "audience" | "content" | "preview" | "settings";

export interface StageDefinition {
  id: WizardStage;
  label: string;
}

export const WIZARD_STAGES: readonly StageDefinition[] = [
  { id: "audience", label: "Audience" },
  { id: "content", label: "Email content" },
  { id: "preview", label: "Preview" },
  { id: "settings", label: "Settings" },
];

export function stageIndex(stage: WizardStage): number {
  const index = WIZARD_STAGES.findIndex((entry) => entry.id === stage);
  return index === -1 ? 0 : index;
}

export const AUDIENCE_BUCKET_ORDER: readonly AudienceBucket[] = [
  "included",
  "warned",
  "blocked",
  "suppressed",
];

export const AUDIENCE_BUCKET_LABEL: Record<AudienceBucket, string> = {
  included: "Included",
  warned: "Warned",
  blocked: "Blocked",
  suppressed: "Suppressed",
};

/** ISO weekday display order, Monday first. */
export const WEEKDAYS: readonly {
  iso: number;
  short: string;
  long: string;
  weekend: boolean;
}[] = [
  { iso: 1, short: "Mon", long: "Monday", weekend: false },
  { iso: 2, short: "Tue", long: "Tuesday", weekend: false },
  { iso: 3, short: "Wed", long: "Wednesday", weekend: false },
  { iso: 4, short: "Thu", long: "Thursday", weekend: false },
  { iso: 5, short: "Fri", long: "Friday", weekend: false },
  { iso: 6, short: "Sat", long: "Saturday", weekend: true },
  { iso: 7, short: "Sun", long: "Sunday", weekend: true },
];

/** "Opener" for position 0, otherwise "Follow-up N". */
export function stepLabel(position: number): string {
  return position === 0 ? "Opener" : `Follow-up ${position}`;
}

/** Truncates a template subject for the picker without breaking mid-word. */
export function truncate(value: string, max: number): string {
  const trimmed = value.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Postgres returns "HH:MM:SS"; the time input wants "HH:MM". */
export function toTimeInput(value: string): string {
  const trimmed = value.trim();
  return /^\d{2}:\d{2}/.test(trimmed) ? trimmed.slice(0, 5) : trimmed;
}

/** True when a lead in the given bucket can be selected in the wizard. */
export function isSelectableBucket(bucket: AudienceBucket): boolean {
  return bucket === "included" || bucket === "warned";
}

export function eligibleEntries(
  bucket: AudienceBucket,
  entries: readonly AudienceEntry[],
): AudienceEntry[] {
  if (!isSelectableBucket(bucket)) return [];
  return [...entries];
}

export function readReasonLabel(entry: AudienceEntry): string {
  switch (entry.reason) {
    case "emailed_recently":
      return "Emailed in the last 30 days";
    case "active_enrollment":
      return "Already in an active sequence";
    case "suppressed_email":
      return "Suppressed email";
    case "suppressed_domain":
      return "Suppressed domain";
    case "included":
      return "Ready to enroll";
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Reads a JSON response without throwing on an empty or malformed body. */
export async function readJson(response: Response): Promise<unknown> {
  try {
    return (await response.json()) as unknown;
  } catch {
    return null;
  }
}

function isClassification(value: unknown): value is AudienceClassification {
  if (
    !isRecord(value) ||
    !Array.isArray(value.entries) ||
    !isRecord(value.buckets) ||
    !isRecord(value.counts)
  ) {
    return false;
  }
  const buckets = value.buckets;
  return AUDIENCE_BUCKET_ORDER.every((bucket) =>
    Array.isArray(buckets[bucket]),
  );
}

/**
 * Accepts the audience classification whether the API wraps it as
 * `{ audience }`, `{ classification }`, or returns it directly. The API
 * workstream owns the envelope; the reader stays tolerant so the wizard works
 * against either shape.
 */
export function readAudienceClassification(
  payload: unknown,
): AudienceClassification | null {
  if (!isRecord(payload)) return null;
  if (isClassification(payload.audience)) return payload.audience;
  if (isClassification(payload.classification)) return payload.classification;
  if (isClassification(payload)) return payload;
  return null;
}

/**
 * Accepts the preview payload whether wrapped as `{ preview }` or returned
 * directly.
 */
export function readSequencePreview(
  payload: unknown,
): SequencePreview | null {
  if (!isRecord(payload)) return null;
  const candidate = isRecord(payload.preview) ? payload.preview : payload;
  if (!Array.isArray(candidate.steps) || !Array.isArray(candidate.emails)) {
    return null;
  }
  return candidate as unknown as SequencePreview;
}

/** Extracts the created/updated sequence id from `{ sequence }` or `{ id }`. */
export function readSequenceId(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  if (isRecord(payload.sequence) && typeof payload.sequence.id === "string") {
    return payload.sequence.id;
  }
  if (typeof payload.id === "string") return payload.id;
  return null;
}

/** The API's snake_case error code, when present. */
export function readErrorCode(payload: unknown): string | null {
  if (!isRecord(payload) || typeof payload.error !== "string") return null;
  return payload.error;
}

export interface AudienceBasicsErrors {
  name?: string;
  category?: string;
}

/** Mirrors the name/category rules in `sequenceSettingsSchema`. */
export function validateAudienceBasics(
  name: string,
  category: string,
): AudienceBasicsErrors {
  const errors: AudienceBasicsErrors = {};
  const trimmedName = name.trim();
  const trimmedCategory = category.trim();

  if (trimmedName === "") {
    errors.name = "Enter a name.";
  } else if (trimmedName.length > SEQUENCE_NAME_MAX) {
    errors.name = `Name must be ${SEQUENCE_NAME_MAX} characters or fewer.`;
  } else if (/[\r\n]/.test(name)) {
    errors.name = "Name must be a single line.";
  }

  if (trimmedCategory === "") {
    errors.category = "Enter a category.";
  } else if (trimmedCategory.length > SEQUENCE_CATEGORY_MAX) {
    errors.category = `Category must be ${SEQUENCE_CATEGORY_MAX} characters or fewer.`;
  } else if (/[\r\n]/.test(category)) {
    errors.category = "Category must be a single line.";
  }

  return errors;
}

/** "Monday–Friday" for the standard window, otherwise a comma list. */
export function formatWindowDays(days: readonly number[]): string {
  const selected = WEEKDAYS.filter((day) => days.includes(day.iso));
  if (selected.length === 0) return "No sending days";
  if (selected.length === 7) return "Every day";
  if (
    selected.length === 5 &&
    selected.every((day) => !day.weekend)
  ) {
    return "Monday–Friday";
  }
  return selected.map((day) => day.short).join(", ");
}
