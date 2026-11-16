/**
 * Sequence request schemas shared by the wizard and the API routes.
 * Client-safe: no server-only imports.
 */

import { z } from "zod";

import { timezoneSchema } from "@/lib/settings/schema";

import { hasTemplateBodyContent } from "@/lib/templates/body";

export const SEQUENCE_NAME_MAX = 200;
export const SEQUENCE_CATEGORY_MAX = 100;
export const SEQUENCE_STEP_DAYS_MAX = 365;
export const SEQUENCE_MAX_STEPS = 20;
export const PREVIEW_LEAD_CAP = 25;
export const PREVIEW_STEP_CAP = 10;
export const PREVIEW_RENDER_CAP = 150;

/** Matches a real audience or lead id array without loading 10k rows first. */
export const SEQUENCE_AUDIENCE_LIST_MAX = 100;
export const SEQUENCE_AUDIENCE_LEAD_MAX = 10_000;

/** The send window is Monday-Friday; the claim never sends on weekends. */
export const SEQUENCE_WINDOW_DAYS = [1, 2, 3, 4, 5] as const;

const singleLine = (value: string) => !/[\r\n]/.test(value);

const sequenceNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(
    SEQUENCE_NAME_MAX,
    `Name must be ${SEQUENCE_NAME_MAX} characters or fewer.`,
  )
  .refine(singleLine, "Name must be a single line.");

const sequenceCategorySchema = z
  .string()
  .trim()
  .min(1, "Enter a category.")
  .max(
    SEQUENCE_CATEGORY_MAX,
    `Category must be ${SEQUENCE_CATEGORY_MAX} characters or fewer.`,
  )
  .refine(singleLine, "Category must be a single line.");

/** "HH:MM" or "HH:MM:SS", 00:00 through 23:59:59. */
const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

const timeOfDaySchema = z
  .string()
  .trim()
  .regex(TIME_OF_DAY, "Use a time like 09:00.");

function secondsOfDay(value: string): number {
  const [hours = "0", minutes = "0", seconds = "0"] = value.split(":");
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

const windowDaysSchema = z
  .array(
    z
      .number()
      .int("Sending days must be whole ISO weekdays.")
      .min(1, "Sending days must be between 1 (Monday) and 5 (Friday).")
      .max(5, "Sending days must be between 1 (Monday) and 5 (Friday)."),
  )
  .min(1, "Choose at least one sending day.")
  .max(5, "Choose at most five sending days.")
  .refine(
    (days) => new Set(days).size === days.length,
    "Choose each sending day once.",
  );

const idArraySchema = (max: number, label: string) =>
  z
    .array(z.uuid(`${label} must be valid ids.`))
    .max(max, `Choose at most ${max.toLocaleString("en-US")} ${label}.`);

const settingsFields = {
  name: sequenceNameSchema,
  category: sequenceCategorySchema,
  mailbox_id: z.uuid("Choose a valid mailbox.").nullable(),
  window_days: windowDaysSchema,
  window_start: timeOfDaySchema,
  window_end: timeOfDaySchema,
  timezone: timezoneSchema,
  include_optout: z.boolean(),
  audience_list_ids: idArraySchema(
    SEQUENCE_AUDIENCE_LIST_MAX,
    "lists",
  ).optional(),
  audience_lead_ids: idArraySchema(
    SEQUENCE_AUDIENCE_LEAD_MAX,
    "leads",
  ).optional(),
};

function windowOrderIsValid(value: {
  window_start?: string;
  window_end?: string;
}): boolean {
  if (value.window_start === undefined || value.window_end === undefined) {
    return true;
  }
  return secondsOfDay(value.window_start) < secondsOfDay(value.window_end);
}

const WINDOW_ORDER_ISSUE: { message: string; path: string[] } = {
  message: "End time must be after start time.",
  path: ["window_end"],
};

/**
 * A full settings object as the wizard's Settings stage sends it. Every
 * field with a database default is defaulted here too, so stage 1 can create a
 * draft with only a name and category.
 */
export const sequenceSettingsSchema = z
  .object({
    ...settingsFields,
    mailbox_id: settingsFields.mailbox_id.default(null),
    window_days: windowDaysSchema.default([1, 2, 3, 4, 5]),
    window_start: timeOfDaySchema.default("09:00"),
    window_end: timeOfDaySchema.default("17:00"),
    timezone: timezoneSchema.default("America/New_York"),
    include_optout: z.boolean().default(false),
  })
  .refine(windowOrderIsValid, WINDOW_ORDER_ISSUE);

/** A partial settings update; at least one field and a valid window if both. */
export const sequenceUpdateSchema = z
  .object(settingsFields)
  .partial()
  .refine(
    (value) => Object.values(value).some((field) => field !== undefined),
    { message: "Provide at least one field." },
  )
  .refine(windowOrderIsValid, WINDOW_ORDER_ISSUE);

const subjectOverrideSchema = z
  .string()
  .trim()
  .max(200, "Subject must be 200 characters or fewer.")
  .refine(singleLine, "Subject must be a single line.")
  .nullable()
  .optional();

const bodyOverrideSchema = z
  .string()
  .trim()
  .max(20_000, "Body must be 20,000 characters or fewer.")
  .nullable()
  .optional();

export const sequenceStepInputSchema = z
  .object({
    position: z
      .number()
      .int("Step positions must be whole numbers.")
      .min(0, "Step positions start at 0."),
    template_id: z.uuid("Choose a valid template.").nullable().optional(),
    subject_override: subjectOverrideSchema,
    body_override: bodyOverrideSchema,
    days_after_previous: z
      .number()
      .int("Days after previous must be a whole number.")
      .min(0, "Days after previous cannot be negative.")
      .max(
        SEQUENCE_STEP_DAYS_MAX,
        `Days after previous must be at most ${SEQUENCE_STEP_DAYS_MAX}.`,
      ),
  })
  .refine((step) => {
    if (step.template_id !== null && step.template_id !== undefined) {
      return true;
    }
    const subject = (step.subject_override ?? "").trim();
    const body = (step.body_override ?? "").trim();
    return subject !== "" && body !== "" && hasTemplateBodyContent(body);
  }, "Choose a template or write both a custom subject and body.");

/**
 * Replace-all steps payload. Positions are exactly 0..n-1 in array order and
 * the opener has 0 days after previous. The SQL RPC enforces the same rules.
 */
export const sequenceStepsSchema = z
  .object({
    steps: z
      .array(sequenceStepInputSchema)
      .min(1, "Add at least one step.")
      .max(
        SEQUENCE_MAX_STEPS,
        `Use ${SEQUENCE_MAX_STEPS} steps or fewer.`,
      ),
  })
  .superRefine((value, ctx) => {
    value.steps.forEach((step, index) => {
      if (step.position !== index) {
        ctx.addIssue({
          code: "custom",
          path: ["steps", index, "position"],
          message: "Steps must be numbered consecutively from 0.",
        });
      }
    });

    if (value.steps[0] !== undefined && value.steps[0].days_after_previous !== 0) {
      ctx.addIssue({
        code: "custom",
        path: ["steps", 0, "days_after_previous"],
        message: "The opener must send 0 days after the previous step.",
      });
    }
  });

/** The wizard's audience classification request. */
export const sequenceAudienceSchema = z.object({
  list_ids: z
    .array(z.uuid("Choose valid lists."))
    .min(1, "Choose at least one list.")
    .max(SEQUENCE_AUDIENCE_LIST_MAX, "Choose at most 100 lists."),
});

const leadIdsSchema = z
  .array(z.uuid("Choose valid leads."))
  .min(1, "Choose at least one lead.")
  .max(SEQUENCE_AUDIENCE_LEAD_MAX, "Choose at most 10,000 leads.");

/** Preview accepts the full selection; the route caps rendered leads. */
export const sequencePreviewSchema = z.object({ lead_ids: leadIdsSchema });

/** Launch accepts the full selection; the RPC re-validates it. */
export const sequenceLaunchSchema = z.object({ lead_ids: leadIdsSchema });

export type SequenceSettingsInput = z.infer<typeof sequenceSettingsSchema>;
export type SequenceUpdateInput = z.infer<typeof sequenceUpdateSchema>;
export type SequenceStepInput = z.infer<typeof sequenceStepInputSchema>;
export type SequenceStepsInput = z.infer<typeof sequenceStepsSchema>;
export type SequenceAudienceInput = z.infer<typeof sequenceAudienceSchema>;
export type SequencePreviewInput = z.infer<typeof sequencePreviewSchema>;
export type SequenceLaunchInput = z.infer<typeof sequenceLaunchSchema>;
