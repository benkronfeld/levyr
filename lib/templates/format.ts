/**
 * Presentation helper for template rows. Client-safe.
 */

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** "Nov 15, 2026" for an ISO timestamp; "—" when the row has no date. */
export function formatTemplateDate(value: string | null): string {
  if (value === null || value.trim() === "") return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return DATE_FORMAT.format(date);
}
