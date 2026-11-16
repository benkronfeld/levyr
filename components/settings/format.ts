/**
 * Presentation helpers for the settings screens. Client-safe.
 */

const DAY_MS = 86_400_000;

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

/** "Nov 15, 2026" for an ISO timestamp; "—" when the value is missing. */
export function formatSettingDate(value: string | null): string {
  if (value === null || value.trim() === "") return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return DATE_FORMAT.format(date);
}

/** "2026-11-15 19:03 UTC" for a timestamp; "—" when missing. */
export function formatSettingDateTime(value: string | null): string {
  if (value === null || value.trim() === "") return "—";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return `${date.toISOString().replace("T", " ").slice(0, 16)} UTC`;
}

/**
 * Whole days since an ISO timestamp, floored and never negative. Returns null
 * for an unparseable value. `now` is passed in so server and client render the
 * same number.
 */
export function tokenAgeDays(value: string, now: number): number | null {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  return Math.max(0, Math.floor((now - timestamp) / DAY_MS));
}
