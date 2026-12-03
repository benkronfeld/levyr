/**
 * Deterministic time formatting for the Inbox and Engagement surfaces.
 *
 * `now` is always passed in so a server render and a later client render
 * produce the same string (the same rule `components/settings/format.ts`
 * follows). Absolute dates are formatted in the owner's timezone from
 * Settings > Defaults, never the server's zone or UTC.
 */

const MINUTE_MS = 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

interface Formatters {
  date: Intl.DateTimeFormat;
  dateYear: Intl.DateTimeFormat;
  dateTime: Intl.DateTimeFormat;
  year: Intl.DateTimeFormat;
}

const FORMATTERS = new Map<string, Formatters>();

function buildFormatters(timeZone: string): Formatters {
  return {
    date: new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      timeZone,
    }),
    dateYear: new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone,
    }),
    dateTime: new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone,
    }),
    year: new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone }),
  };
}

/**
 * Cached formatters for a zone. Settings validates the value, but a bad zone
 * must never crash a render, so fall back to UTC.
 */
function formattersFor(timeZone: string): Formatters {
  const cached = FORMATTERS.get(timeZone);
  if (cached !== undefined) return cached;

  let built: Formatters;
  try {
    built = buildFormatters(timeZone);
  } catch {
    if (timeZone === "UTC") throw new Error("Invalid UTC timezone");
    return formattersFor("UTC");
  }

  FORMATTERS.set(timeZone, built);
  return built;
}

function parse(value: string): number | null {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Short elapsed-time label: `just now`, `5m ago`, `3h ago`, `2d ago`, then an
 * absolute date (`Nov 12`, or `Nov 12, 2025` across a year boundary) in
 * `timeZone`.
 */
export function formatRelativeTime(
  value: string,
  now: number,
  timeZone: string,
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

  const formatters = formattersFor(timeZone);
  const sameYear =
    formatters.year.format(timestamp) === formatters.year.format(now);
  return (sameYear ? formatters.date : formatters.dateYear).format(timestamp);
}

/**
 * Absolute date and time in `timeZone`, for example `Nov 19, 2026, 3:04 PM`
 * for a New York setting.
 */
export function formatMessageDate(
  value: string,
  timeZone: string,
  emptyLabel = "—",
): string {
  const timestamp = parse(value);
  if (timestamp === null) return emptyLabel;
  return formattersFor(timeZone).dateTime.format(timestamp);
}
