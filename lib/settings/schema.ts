/**
 * Settings and suppression request schemas shared by the settings UI and the
 * API routes. Client-safe: no server-only imports.
 */

import { z } from "zod";

import { paginationSchema } from "@/lib/pagination";
import { hasTemplateBodyContent } from "@/lib/templates/body";

export const SETTINGS_CAP_MIN = 0;
export const SETTINGS_CAP_MAX = 1000;
export const SETTINGS_GAP_MIN_SECONDS = 15;
export const SETTINGS_GAP_MAX_SECONDS = 3600;

const singleLine = (value: string) => !/[\r\n]/.test(value);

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
  })
  .refine(
    (value) =>
      value.default_daily_cap !== undefined ||
      value.timezone !== undefined ||
      value.min_gap_seconds !== undefined ||
      value.max_gap_seconds !== undefined ||
      value.default_window_days !== undefined ||
      value.default_window_start !== undefined ||
      value.default_window_end !== undefined,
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

export const SUPPRESSION_REASONS = ["unsubscribe", "bounce", "manual"] as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[number];

/** Trim and lowercase an email before storing it in the citext column. */
export function normalizeSuppressionEmail(input: string): string {
  return input.trim().toLowerCase();
}

/**
 * Normalizes a user-entered domain: strips a scheme, a protocol-relative
 * prefix, the path/query/fragment, leading `@` signs, a port, and trailing
 * dots, then lowercases the rest. `https://@Example.com/path` -> `example.com`.
 */
export function normalizeSuppressionDomain(input: string): string {
  let value = input.trim();
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//i, "");
  value = value.replace(/^\/\//, "");
  value = value.split(/[/?#]/, 1)[0] ?? "";
  value = value.replace(/^@+/, "");
  value = value.replace(/:\d+$/, "");
  value = value.replace(/\.+$/, "");
  return value.toLowerCase();
}

const suppressionEmailSchema = z
  .string()
  .trim()
  .transform((value) => value.toLowerCase())
  .pipe(z.email("Enter a valid email address.").max(320));

const suppressionDomainSchema = z
  .string()
  .trim()
  .refine(singleLine, "Domain must be a single line.")
  .transform(normalizeSuppressionDomain)
  .refine((value) => value.length <= 253, "Domain is too long.")
  .refine((value) => value !== "", "Enter a domain.")
  .refine(
    (value) => !/[\s/@]/.test(value),
    "Enter a domain without spaces, slashes, or @.",
  );

/** Exactly one of `email` or `domain`; `reason` defaults to a manual add. */
export const suppressionCreateSchema = z
  .object({
    email: suppressionEmailSchema.optional(),
    domain: suppressionDomainSchema.optional(),
    reason: z.enum(SUPPRESSION_REASONS).default("manual"),
  })
  .refine(
    (value) =>
      (value.email !== undefined) !== (value.domain !== undefined),
    {
      message: "Provide either an email or a domain, not both.",
      path: ["email"],
    },
  );

/** Suppression list query: pagination plus an optional search term. */
export const suppressionQuerySchema = z
  .object({
    q: z.string().trim().max(100, "Search is too long.").optional(),
  })
  .extend(paginationSchema.shape);

export type SettingsUpdateInput = z.infer<typeof settingsUpdateSchema>;
export type MailboxCapInput = z.infer<typeof mailboxCapSchema>;
export type MailboxUpdateInput = z.infer<typeof mailboxUpdateSchema>;
export type SuppressionCreateInput = z.infer<typeof suppressionCreateSchema>;
export type SuppressionQueryInput = z.infer<typeof suppressionQuerySchema>;
