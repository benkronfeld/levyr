/**
 * A short, common IANA timezone list shared by the Settings defaults form and
 * the sequence wizard. Client-safe: no server-only imports.
 *
 * This is deliberately not the full IANA database; both forms let the user
 * type any valid zone as a custom value. America/New_York stays first because
 * it is the seeded default.
 */

export const COMMON_TIMEZONES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Asia/Tokyo",
  "Asia/Singapore",
  "Australia/Sydney",
  "UTC",
] as const;

export type CommonTimezone = (typeof COMMON_TIMEZONES)[number];

/** True when `value` is one of the listed common zones. */
export function isCommonTimezone(value: string): value is CommonTimezone {
  return (COMMON_TIMEZONES as readonly string[]).includes(value);
}
