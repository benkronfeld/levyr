/**
 * The few words a conversation timeline shows for an email. Pure and
 * client-safe; `summarize.ts` asks the model for better ones.
 */

export const SUMMARY_MAX_WORDS = 6;

/** Without a model: the subject's first words, so a line always shows. */
export function fallbackSummary(subject: string): string {
  const words = subject
    .replace(/^\s*(?:(?:re|fwd?):\s*)+/i, "")
    .split(/\s+/)
    .filter((word) => word !== "");

  return words.slice(0, SUMMARY_MAX_WORDS).join(" ") || "(no subject)";
}

/** A model's line, or null when it is empty or runs well past the limit. */
export function acceptSummary(value: string): string | null {
  const summary = value.replace(/\s+/g, " ").trim().replace(/[.]+$/, "");
  const words = summary === "" ? 0 : summary.split(" ").length;

  return words > 0 && words <= SUMMARY_MAX_WORDS + 2 ? summary : null;
}
