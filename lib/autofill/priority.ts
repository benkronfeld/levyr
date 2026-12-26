/**
 * The local priority rule autofill applies to an unranked lead. No provider or
 * model is involved. Client-safe.
 */

import type { LeadPriority } from "@/lib/leads/types";

const HIGH =
  /\b(founder|co-?founder|ceo|chief executive|recruiter|recruiting|recruitment|hiring|talent)\b/i;
const MEDIUM = /\b(director|head|manager)\b/i;

/** Null when there is no job title to judge. */
export function priorityFromJobTitle(
  jobTitle: string | null | undefined,
): LeadPriority | null {
  const title = jobTitle?.trim() ?? "";
  if (title === "") return null;
  if (HIGH.test(title)) return "high";
  return MEDIUM.test(title) ? "medium" : "low";
}
