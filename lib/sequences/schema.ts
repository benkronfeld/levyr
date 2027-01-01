/**
 * Sequence request schemas shared by the wizard and the API routes.
 * Client-safe: no server-only imports.
 */

import { z } from "zod";

import {
  isTimeOrderValid,
  timeOfDaySchema,
  timezoneSchema,
  windowDaysSchema,
} from "@/lib/settings/schema";

import { hasTemplateBodyContent } from "@/lib/templates/body";

export const SEQUENCE_NAME_MAX = 200;
/** A rendered subject can reach 250 chars (`engine/render`); overrides follow. */
export const OVERRIDE_SUBJECT_MAX = 250;
export const SEQUENCE_STEP_DAYS_MAX = 30;
/** One intro email plus at most three follow-ups. */
export const SEQUENCE_MAX_STEPS = 4;
export const FOLLOW_UP_LIMIT_MESSAGE =
  "Use one intro and up to 3 follow-ups.";
export const PREVIEW_LEAD_CAP = 25;
export const PREVIEW_STEP_CAP = 10;
export const PREVIEW_RENDER_CAP = 150;

/** Matches a real audience or lead id array without loading 10k rows first. */
export const SEQUENCE_AUDIENCE_LIST_MAX = 100;
export const SEQUENCE_AUDIENCE_LEAD_MAX = 10_000;

/** Every ISO weekday is selectable; weekends are allowed. */
export const SEQUENCE_WINDOW_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;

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

const idArraySchema = (max: number, label: string) =>
  z
    .array(z.uuid(`${label} must be valid ids.`))
    .max(max, `Choose at most ${max.toLocaleString("en-US")} ${label}.`);

const settingsFields = {
  name: sequenceNameSchema,
  mailbox_id: z.uuid("Choose a valid mailbox.").nullable(),
  window_days: windowDaysSchema,
  window_start: timeOfDaySchema,
  window_end: timeOfDaySchema,
  timezone: timezoneSchema,
  audience_list_ids: idArraySchema(
    SEQUENCE_AUDIENCE_LIST_MAX,
    "lists",
  ).optional(),
  audience_lead_ids: idArraySchema(
    SEQUENCE_AUDIENCE_LEAD_MAX,
    "leads",
  ).optional(),
};

/** True unless both times are present and the end is not after the start. */
export function windowOrderIsValid(value: {
  window_start?: string;
  window_end?: string;
}): boolean {
  return isTimeOrderValid(value.window_start, value.window_end);
}

const WINDOW_ORDER_ISSUE: { message: string; path: string[] } = {
  message: "End time must be after start time.",
  path: ["window_end"],
};

/** What a new signal starts with: every day, all day, New York time. */
export const DEFAULT_SEND_WINDOW = {
  days: [1, 2, 3, 4, 5, 6, 7],
  start: "00:00",
  end: "23:59",
  timezone: "America/New_York",
};

/**
 * A full settings object as the wizard's Settings stage sends it. Every
 * field with a database default is defaulted here too, so stage 1 can create a
 * draft with only a name.
 */
export const sequenceSettingsSchema = z
  .object({
    ...settingsFields,
    mailbox_id: settingsFields.mailbox_id.default(null),
    window_days: windowDaysSchema.default([...DEFAULT_SEND_WINDOW.days]),
    window_start: timeOfDaySchema.default(DEFAULT_SEND_WINDOW.start),
    window_end: timeOfDaySchema.default(DEFAULT_SEND_WINDOW.end),
    timezone: timezoneSchema.default(DEFAULT_SEND_WINDOW.timezone),
  })
  .refine(windowOrderIsValid, WINDOW_ORDER_ISSUE);

/**
 * A create request. `client_token` is the browser's idempotency key: a retry
 * after a lost response returns the draft the first attempt created.
 */
export const sequenceCreateSchema = sequenceSettingsSchema.and(
  z.object({ client_token: z.uuid("Choose a valid token.").optional() }),
);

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
    const body = (step.body_override ?? "").trim();
    if (step.template_id !== null && step.template_id !== undefined) {
      // The template supplies the fallback body, but an explicit override must
      // still render something: an emptied composer serializes as "<p></p>",
      // which would fail the send as empty_body and stop the enrollment.
      return body === "" || hasTemplateBodyContent(body);
    }
    const subject = (step.subject_override ?? "").trim();
    // A follow-up may leave the subject blank to reply in the previous
    // thread; the opener must always supply one.
    const subjectIsValid = step.position === 0 ? subject !== "" : true;
    return subjectIsValid && body !== "" && hasTemplateBodyContent(body);
  }, "Choose a template or write a custom body; the opener also needs a custom subject.")
  .refine((step) => step.position === 0 || step.days_after_previous >= 1, {
    message: "A follow-up must wait at least 1 day.",
    path: ["days_after_previous"],
  });

/**
 * Replace-all steps payload. Positions are exactly 0..n-1 in array order and
 * the opener has 0 days after previous. The SQL RPC enforces the same rules.
 *
 * `removed_positions` lists the positions the user deleted from the previously
 * saved list, in removal order, so per-recipient overrides can be remapped
 * instead of silently attaching to another step. `step_count_before` is the
 * saved count the removals refer to (a staleness guard), and `step_save_id` is
 * the batch's idempotency key: a retried save with the same id does not remap
 * the overrides twice, even when the new step count equals the old one.
 */
export const sequenceStepsSchema = z
  .object({
    steps: z
      .array(sequenceStepInputSchema)
      .min(1, "Add at least one step.")
      .max(
        SEQUENCE_MAX_STEPS,
        FOLLOW_UP_LIMIT_MESSAGE,
      ),
    removed_positions: z
      .array(
        z
          .number()
          .int("Removed step positions must be whole numbers.")
          .min(0, "Removed step positions start at 0."),
      )
      .max(SEQUENCE_MAX_STEPS)
      .optional(),
    step_count_before: z
      .number()
      .int("The saved step count must be a whole number.")
      .min(0)
      .optional(),
    step_save_id: z.uuid("The step save id must be a valid id.").optional(),
  })
  .refine(
    (value) =>
      value.removed_positions === undefined
        ? value.step_count_before === undefined
        : value.step_count_before !== undefined,
    {
      message: "Send the removed positions with the saved step count.",
      path: ["removed_positions"],
    },
  )
  .refine(
    (value) =>
      value.removed_positions === undefined ||
      value.removed_positions.length === 0 ||
      value.step_save_id !== undefined,
    {
      // Without the id a retry could remap the same overrides twice.
      message: "Send the save id with the removed positions.",
      path: ["step_save_id"],
    },
  )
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

/**
 * One per-recipient override. Blank fields are stored as null so each part
 * falls back to the step on its own; both blank means "remove the override".
 */
export const sequenceRecipientOverrideSchema = z.object({
  step_position: z
    .number()
    .int("Step positions must be whole numbers.")
    .min(0, "Step positions start at 0."),
  lead_id: z.uuid("Choose a valid lead."),
  subject: z
    .string()
    .trim()
    .max(
      OVERRIDE_SUBJECT_MAX,
      `Subject must be ${OVERRIDE_SUBJECT_MAX} characters or fewer.`,
    )
    .refine(singleLine, "Subject must be a single line.")
    .nullable()
    .default(null),
  body: z
    .string()
    .trim()
    .max(20_000, "Body must be 20,000 characters or fewer.")
    .refine(
      (value) => value.trim() === "" || hasTemplateBodyContent(value),
      "Write a body.",
    )
    .nullable()
    .default(null),
});

/** Preview accepts the full selection; the route caps rendered leads. */
export const sequencePreviewSchema = z.object({ lead_ids: leadIdsSchema });

/** Launch accepts the full selection; the RPC re-validates it. */
export const sequenceLaunchSchema = z.object({ lead_ids: leadIdsSchema });

export type SequenceSettingsInput = z.infer<typeof sequenceSettingsSchema>;
export type SequenceCreateInput = z.infer<typeof sequenceCreateSchema>;
export type SequenceUpdateInput = z.infer<typeof sequenceUpdateSchema>;
export type SequenceStepInput = z.infer<typeof sequenceStepInputSchema>;
export type SequenceStepsInput = z.infer<typeof sequenceStepsSchema>;
export type SequenceAudienceInput = z.infer<typeof sequenceAudienceSchema>;
export type SequenceRecipientOverrideInput = z.infer<
  typeof sequenceRecipientOverrideSchema
>;
export type SequencePreviewInput = z.infer<typeof sequencePreviewSchema>;
export type SequenceLaunchInput = z.infer<typeof sequenceLaunchSchema>;
