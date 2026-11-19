/**
 * Deterministic time formatting for the Inbox and Engagement surfaces.
 *
 * `now` is always passed in so a server render and a later client render
 * produce the same string (the same rule `components/settings/format.ts`
 * follows). Dates are formatted in UTC, matching the rest of the app.
 */

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

const DATE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const DATE_YEAR_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

const DATE_TIME_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

function parse(value: string): number | null {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Short elapsed-time label: `just now`, `5m ago`, `3h ago`, `2d ago`, then an
 * absolute date (`Nov 12`, or `Nov 12, 2025` across a year boundary).
 */
export function formatRelativeTime(
  value: string,
  now: number,
  emptyLabel = "—",
): string {
  const timestamp = parse(value);
  if (timestamp === null) return emptyLabel;

  const elapsed = now - timestamp;
  if (elapsed < MINUTE_MS) return "just now";

  const minutes = Math.floor(elapsed / MINUTE_MS);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(elapsed / HOUR_MS);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(elapsed / DAY_MS);
  if (days < 7) return `${days}d ago`;

  const sameYear =
    new Date(timestamp).getUTCFullYear() === new Date(now).getUTCFullYear();
  return (sameYear ? DATE_FORMAT : DATE_YEAR_FORMAT).format(timestamp);
}

/** Absolute date and time, for example `Nov 19, 2026, 3:04 PM` (UTC). */
export function formatMessageDate(value: string, emptyLabel = "—"): string {
  const timestamp = parse(value);
  if (timestamp === null) return emptyLabel;
  return DATE_TIME_FORMAT.format(timestamp);
}
