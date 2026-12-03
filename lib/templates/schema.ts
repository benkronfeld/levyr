/**
 * Template request schemas shared by the editor and the API routes.
 * Client-safe: no server-only imports.
 */

import { z } from "zod";

import { hasTemplateBodyContent } from "./body";

export const TEMPLATE_NAME_MAX = 200;
export const TEMPLATE_SUBJECT_MAX = 200;
export const TEMPLATE_BODY_MAX = 20_000;
export const TEMPLATE_SAMPLE_TEXT_MAX = 200;
export const TEMPLATE_WEBSITE_MAX = 500;

const singleLine = (value: string) => !/[\r\n]/.test(value);

const templateNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(TEMPLATE_NAME_MAX, `Name must be ${TEMPLATE_NAME_MAX} characters or fewer.`)
  .refine(singleLine, "Name must be a single line.");

/**
 * Optional subject. A blank subject is stored as null: a follow-up step with no
 * subject of its own replies in the previous email's thread. When present it
 * must still be one line and within the cap.
 */
const templateSubjectSchema = z
  .string()
  .trim()
  .max(
    TEMPLATE_SUBJECT_MAX,
    `Subject must be ${TEMPLATE_SUBJECT_MAX} characters or fewer.`,
  )
  .refine(singleLine, "Subject must be a single line.")
  .transform((value) => (value === "" ? null : value));

/**
 * The body is the composer's HTML. It must contain visible text or an image,
 * so an empty editor document ("<p></p>") is rejected.
 */
const templateBodySchema = z
  .string()
  .trim()
  .max(TEMPLATE_BODY_MAX, "Body must be 20,000 characters or fewer.")
  .refine(hasTemplateBodyContent, "Write a body.");

export const templateCreateSchema = z.object({
  name: templateNameSchema,
  subject: templateSubjectSchema
    .nullish()
    .transform((value) => value ?? null),
  body: templateBodySchema,
});

/** Every field optional, but a patch must change something. */
export const templateUpdateSchema = z
  .object({
    name: templateNameSchema.optional(),
    subject: templateSubjectSchema.nullish(),
    body: templateBodySchema.optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.subject !== undefined ||
      value.body !== undefined,
    { message: "Provide a name, subject, or body." },
  );

const sampleText = z
  .string()
  .trim()
  .max(
    TEMPLATE_SAMPLE_TEXT_MAX,
    `Must be ${TEMPLATE_SAMPLE_TEXT_MAX} characters or fewer.`,
  )
  .refine(singleLine, "Must be a single line.")
  .nullable()
  .optional();

/**
 * Preview-side lead. `website` is a token value, not a stored URL, so a bare
 * domain is valid and no normalization is applied.
 */
export const templateSampleLeadSchema = z.object({
  full_name: sampleText,
  first_name: sampleText,
  last_name: sampleText,
  company: sampleText,
  job_title: sampleText,
  website: z
    .string()
    .trim()
    .max(
      TEMPLATE_WEBSITE_MAX,
      `Website must be ${TEMPLATE_WEBSITE_MAX} characters or fewer.`,
    )
    .refine(singleLine, "Website must be a single line.")
    .nullable()
    .optional(),
});

/**
 * Preview is a read-only transformation, so a half-typed draft is valid:
 * blank subject and body are allowed and only caps apply.
 */
export const templatePreviewSchema = z.object({
  subject: z
    .string()
    .trim()
    .max(
      TEMPLATE_SUBJECT_MAX,
      `Subject must be ${TEMPLATE_SUBJECT_MAX} characters or fewer.`,
    )
    .refine(singleLine, "Subject must be a single line."),
  body: z
    .string()
    .trim()
    .max(TEMPLATE_BODY_MAX, "Body must be 20,000 characters or fewer."),
  sample_lead: templateSampleLeadSchema.nullish(),
});

/**
 * A complete template order, first row first. The first id is the default
 * template (and the sequence wizard's pre-selection).
 */
export const templateOrderSchema = z.object({
  ids: z
    .array(z.uuid("Choose a valid template."))
    .min(1, "Choose at least one template.")
    .max(500, "Reorder 500 or fewer templates.")
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Templates must be unique.",
    ),
});

export type TemplateCreateInput = z.infer<typeof templateCreateSchema>;
export type TemplateUpdateInput = z.infer<typeof templateUpdateSchema>;
export type TemplateSampleLeadInput = z.infer<typeof templateSampleLeadSchema>;
export type TemplatePreviewInput = z.infer<typeof templatePreviewSchema>;
export type TemplateOrderInput = z.infer<typeof templateOrderSchema>;
