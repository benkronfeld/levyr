/**
 * Settings request schemas shared by the settings UI and the
 * API routes. Client-safe: no server-only imports.
 */

import { z } from "zod";

import { hasTemplateBodyContent } from "@/lib/templates/body";

export const SETTINGS_CAP_MIN = 0;
export const SETTINGS_CAP_MAX = 1000;
export const SETTINGS_GAP_MIN_SECONDS = 15;
export const SETTINGS_GAP_MAX_SECONDS = 3600;
export const WONDEV_BUDGET_MAX_USD = 100_000;

/** True when `Intl.DateTimeFormat` accepts the zone name. */
export function isValidTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .trim()
  .min(1, "Choose a timezone.")
  .max(100, "Timezone is too long.")
  .refine(isValidTimezone, "Choose a valid timezone.");

/** Every ISO weekday is selectable for a send window. */
export const WINDOW_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** "HH:MM" or "HH:MM:SS", 00:00 through 23:59:59. */
const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

export const timeOfDaySchema = z
  .string()
  .trim()
  .regex(TIME_OF_DAY, "Use a time like 09:00.");

export const windowDaysSchema = z
  .array(
    z
      .number()
      .int("Sending days must be whole ISO weekdays.")
      .min(1, "Sending days must be between 1 (Monday) and 7 (Sunday).")
      .max(7, "Sending days must be between 1 (Monday) and 7 (Sunday)."),
  )
  .min(1, "Choose at least one sending day.")
  .max(7, "Choose at most seven sending days.")
  .refine(
    (days) => new Set(days).size === days.length,
    "Choose each sending day once.",
  );

/** Seconds since midnight for an already-validated "HH:MM[:SS]" value. */
export function secondsOfDay(value: string): number {
  const [hours = "0", minutes = "0", seconds = "0"] = value.split(":");
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

/** True when the end time is after the start, or when either is absent. */
export function isTimeOrderValid(
  start: string | undefined,
  end: string | undefined,
): boolean {
  if (start === undefined || end === undefined) return true;
  return secondsOfDay(start) < secondsOfDay(end);
}

const dailyCapSchema = z
  .number()
  .int("Daily cap must be a whole number.")
  .min(SETTINGS_CAP_MIN, "Daily cap cannot be negative.")
  .max(SETTINGS_CAP_MAX, `Daily cap must be at most ${SETTINGS_CAP_MAX}.`);

const gapSecondsSchema = z
  .number()
  .int("Gap must be a whole number of seconds.")
  .min(
    SETTINGS_GAP_MIN_SECONDS,
    `Gap must be at least ${SETTINGS_GAP_MIN_SECONDS} seconds.`,
  )
  .max(
    SETTINGS_GAP_MAX_SECONDS,
    `Gap must be at most ${SETTINGS_GAP_MAX_SECONDS} seconds.`,
  );

/** The won.dev monthly budget in USD; null clears it. */
const wondevBudgetSchema = z
  .number("Enter a number.")
  .positive("Budget must be more than $0.")
  .min(0.01, "Budget must be at least $0.01.")
  .max(
    WONDEV_BUDGET_MAX_USD,
    `Budget must be at most $${WONDEV_BUDGET_MAX_USD.toLocaleString("en-US")}.`,
  )
  // Not multipleOf: cents are not exact in floating point.
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-6,
    "Use at most 2 decimals.",
  )
  .nullable();

/**
 * A defaults patch: every field optional, at least one required, and the max
 * gap may not be below the min gap when both are supplied.
 */
export const settingsUpdateSchema = z
  .object({
    default_daily_cap: dailyCapSchema.optional(),
    timezone: timezoneSchema.optional(),
    min_gap_seconds: gapSecondsSchema.optional(),
    max_gap_seconds: gapSecondsSchema.optional(),
    default_window_days: windowDaysSchema.optional(),
    default_window_start: timeOfDaySchema.optional(),
    default_window_end: timeOfDaySchema.optional(),
    wondev_monthly_budget_usd: wondevBudgetSchema.optional(),
  })
  .refine(
    (value) =>
      value.default_daily_cap !== undefined ||
      value.timezone !== undefined ||
      value.min_gap_seconds !== undefined ||
      value.max_gap_seconds !== undefined ||
      value.default_window_days !== undefined ||
      value.default_window_start !== undefined ||
      value.default_window_end !== undefined ||
      value.wondev_monthly_budget_usd !== undefined,
    { message: "Provide at least one setting." },
  )
  .refine(
    (value) =>
      isTimeOrderValid(value.default_window_start, value.default_window_end),
    {
      message: "End time must be after start time.",
      path: ["default_window_end"],
    },
  )
  .refine(
    (value) =>
      value.min_gap_seconds === undefined ||
      value.max_gap_seconds === undefined ||
      value.max_gap_seconds >= value.min_gap_seconds,
    {
      message: "Max gap must be at least the min gap.",
      path: ["max_gap_seconds"],
    },
  );

/** A single mailbox's per-mailbox daily cap. */
export const mailboxCapSchema = z.object({
  daily_cap: dailyCapSchema,
});

export const MAILBOX_SIGNATURE_MAX = 20_000;

/**
 * A mailbox signature is composer HTML. It is stored as null when the editor
 * holds nothing visible, so an empty editor clears the signature instead of
 * saving "<p></p>".
 */
const mailboxSignatureSchema = z
  .string()
  .trim()
  .max(
    MAILBOX_SIGNATURE_MAX,
    `Signature must be ${MAILBOX_SIGNATURE_MAX.toLocaleString("en-US")} characters or fewer.`,
  )
  .transform((value) => (hasTemplateBodyContent(value) ? value : null));

/** Every field optional, but a mailbox patch must change something. */
export const mailboxUpdateSchema = z
  .object({
    daily_cap: dailyCapSchema.optional(),
    signature: mailboxSignatureSchema.optional(),
  })
  .refine(
    (value) => value.daily_cap !== undefined || value.signature !== undefined,
    { message: "Provide a daily cap or signature." },
  );

export type SettingsUpdateInput = z.infer<typeof settingsUpdateSchema>;
export type MailboxCapInput = z.infer<typeof mailboxCapSchema>;
export type MailboxUpdateInput = z.infer<typeof mailboxUpdateSchema>;
