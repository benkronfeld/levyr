/**
 * Pure timezone-aware send-window math. Client-safe: no server-only imports,
 * no dependencies — Intl.DateTimeFormat is the only timezone source.
 *
 * The claim RPC evaluates the same rules in SQL. This helper is used when
 * scheduling the NEXT step after a send, so a message created late on Friday
 * lands on Monday morning at the same local time.
 */

export interface SendWindow {
  timezone: string;
  /** ISO weekdays: 1 = Monday … 7 = Sunday. */
  windowDays: number[];
  /** "HH:MM" or "HH:MM:SS". */
  windowStart: string;
  /** "HH:MM" or "HH:MM:SS"; the window is end-exclusive. */
  windowEnd: string;
}

export interface ZonedParts {
  year: number;
  /** 1-12. */
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** 1 = Monday … 7 = Sunday. */
  isoWeekday: number;
}

const MAX_DAYS = 14;
/**
 * Leave the 2-minute review window plus a 1-minute tick before the window
 * closes, so a message scheduled late in the day can still be claimed today
 * instead of slipping to the next allowed day.
 */
const REVIEW_LEAD_MS = 3 * 60_000;
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timezone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timezone);
  if (formatter === undefined) {
    // Throws RangeError for an unknown timezone. Callers validate first
    // (lib/settings/schema.ts); the claim offers no invalid-zone rows.
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(timezone, formatter);
  }
  return formatter;
}

function partValue(
  parts: Intl.DateTimeFormatPart[],
  type: Intl.DateTimeFormatPartTypes,
): number {
  const part = parts.find((candidate) => candidate.type === type);
  if (part === undefined) {
    throw new Error(`Unable to read ${type} from a formatted date.`);
  }
  return Number(part.value);
}

/** Calendar and clock parts of an instant in a named timezone. */
export function zonedParts(date: Date, timezone: string): ZonedParts {
  const parts = formatterFor(timezone).formatToParts(date);
  const year = partValue(parts, "year");
  const month = partValue(parts, "month");
  const day = partValue(parts, "day");
  const hour = partValue(parts, "hour");
  const minute = partValue(parts, "minute");
  const second = partValue(parts, "second");

  // The ISO weekday follows from the local calendar date, not the UTC date.
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    isoWeekday: utcDay === 0 ? 7 : utcDay,
  };
}

/**
 * Offset of a timezone at an instant: positive east of UTC, negative west.
 * Formatting the instant in the zone and reading it back as if it were UTC
 * gives the offset without any third-party library.
 */
function offsetMilliseconds(timezone: string, instant: Date): number {
  const parts = zonedParts(instant, timezone);
  // zonedParts has second resolution, so compare against whole seconds.
  const instantSeconds = Math.floor(instant.getTime() / 1000) * 1000;
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - instantSeconds;
}

/**
 * The UTC instant for a local wall-clock time in a timezone. The two-pass
 * offset handles DST boundaries: the first guess uses the offset at the
 * guessed instant, the second corrects it when the offset differs.
 */
function wallClockToInstant(
  timezone: string,
  year: number,
  month: number,
  day: number,
  secondsOfDay: number,
): Date {
  const hour = Math.floor(secondsOfDay / 3600);
  const minute = Math.floor((secondsOfDay % 3600) / 60);
  const second = secondsOfDay % 60;
  const guess = Date.UTC(year, month - 1, day, hour, minute, second);

  const firstOffset = offsetMilliseconds(timezone, new Date(guess));
  let instant = guess - firstOffset;

  const correctedOffset = offsetMilliseconds(timezone, new Date(instant));
  if (correctedOffset !== firstOffset) {
    instant = guess - correctedOffset;
  }

  return new Date(instant);
}

function parseTimeOfDay(value: string): number {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(
    value.trim(),
  );
  if (match === null) {
    throw new Error(`Invalid time of day: ${value}`);
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] === undefined ? 0 : Number(match[3]);
  if (hours > 23 || minutes > 59 || seconds > 59) {
    throw new Error(`Invalid time of day: ${value}`);
  }

  return hours * 3600 + minutes * 60 + seconds;
}

interface CivilDay {
  year: number;
  month: number;
  day: number;
  isoWeekday: number;
}

/** Adds whole calendar days without touching timezone offsets. */
function addCivilDays(
  year: number,
  month: number,
  day: number,
  offset: number,
): CivilDay {
  const date = new Date(Date.UTC(year, month - 1, day + offset));
  const utcDay = date.getUTCDay();
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    isoWeekday: utcDay === 0 ? 7 : utcDay,
  };
}

/** The instant the calendar day containing `date` began in a named timezone. */
export function startOfZonedDay(date: Date, timezone: string): Date {
  const { year, month, day } = zonedParts(date, timezone);
  const midnight = wallClockToInstant(timezone, year, month, day, 0);
  if (zonedParts(midnight, timezone).day === day) return midnight;
  // DST skipped midnight here, so the day begins an hour later.
  return wallClockToInstant(timezone, year, month, day, 3600);
}

/**
 * The first instant at or after both `desired` and `now` that falls inside the
 * window on an allowed ISO weekday.
 *
 * - A desired time inside an open window is returned unchanged.
 * - A desired time before the window jumps to the window start that day.
 * - A desired time at or after the end-exclusive window close rolls to the
 *   next allowed weekday, keeping the same local window start (DST-safe).
 * - A time in the final three minutes of the window is pulled back to
 *   `window_end - 3 minutes` (or the window start for a shorter window) so the
 *   message can still be reviewed and claimed that day. Near the close this
 *   result may precede `now`, but it never falls outside the window.
 *
 * Every ISO weekday (1-7) is honored, including weekends. An empty day list
 * falls back to all seven days; the schema and the database both reject an
 * empty window before it can be saved.
 */
export function nextValidSendTime(
  desired: Date,
  window: SendWindow,
  now: Date,
): Date {
  const anchorMs = Math.max(desired.getTime(), now.getTime());
  const startSeconds = parseTimeOfDay(window.windowStart);
  const endSeconds = parseTimeOfDay(window.windowEnd);
  if (startSeconds >= endSeconds) {
    throw new Error("Send window start must be before its end.");
  }

  const days = window.windowDays.filter((day) => day >= 1 && day <= 7);
  const allowedDays = new Set(
    days.length > 0 ? days : [1, 2, 3, 4, 5, 6, 7],
  );
  const anchor = new Date(anchorMs);
  const local = zonedParts(anchor, window.timezone);

  for (let offset = 0; offset <= MAX_DAYS; offset += 1) {
    const civil = addCivilDays(local.year, local.month, local.day, offset);
    if (!allowedDays.has(civil.isoWeekday)) continue;

    const start = wallClockToInstant(
      window.timezone,
      civil.year,
      civil.month,
      civil.day,
      startSeconds,
    );
    const end = wallClockToInstant(
      window.timezone,
      civil.year,
      civil.month,
      civil.day,
      endSeconds,
    );

    if (anchorMs >= end.getTime()) continue;
    if (anchorMs < start.getTime()) return start;

    // A time in the window's final minutes cannot be reviewed and claimed
    // before the close; pull it back so it still sends that day. A window
    // shorter than the lead falls back to its start.
    const latest = end.getTime() - REVIEW_LEAD_MS;
    if (anchorMs > latest) {
      return new Date(Math.max(start.getTime(), latest));
    }
    return anchor;
  }

  throw new Error(`No valid send time within ${MAX_DAYS} days.`);
}
