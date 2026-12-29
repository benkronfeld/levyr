/**
 * The steps Find contact and Find company report while they work. `from` is
 * where the bar stands when a step starts and `to` is where the next one does.
 * Client-safe.
 */

export interface ProgressStage {
  label: string;
  from: number;
  to: number;
}

export type ReportProgress = (stage: ProgressStage) => void;

export const CONTACT_STAGES = {
  search: { label: "Searching for them", from: 4, to: 55 },
  company: { label: "Researching their company", from: 55, to: 80 },
  email: { label: "Looking for their email", from: 80, to: 88 },
  finish: { label: "Writing their bio and saving", from: 88, to: 97 },
} as const satisfies Record<string, ProgressStage>;

export const COMPANY_STAGES = {
  search: { label: "Finding the company", from: 4, to: 30 },
  details: { label: "Reading up on the company", from: 30, to: 70 },
  finish: { label: "Adding the logo, tags and bio", from: 70, to: 97 },
} as const satisfies Record<string, ProgressStage>;

export const DONE_STAGE: ProgressStage = { label: "Done", from: 100, to: 100 };

/** How long a Find may take before it is cancelled. */
export const FIND_LIMIT_MS = 60_000;
export const FIND_TIMED_OUT = "Search failed. Try again.";
