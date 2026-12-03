/**
 * Request and model-output schemas for the writing check. Client-safe: the
 * request schema is shared with the composer's client, and the model schema is
 * imported by the server service.
 */

import { z } from "zod";

import { hasTemplateBodyContent } from "@/lib/templates/body";
import {
  TEMPLATE_BODY_MAX,
  TEMPLATE_SUBJECT_MAX,
} from "@/lib/templates/schema";

import { WRITING_TONES } from "./types";

/** Both authoring surfaces store at most the template limits. */
export const WRITING_SUBJECT_MAX = TEMPLATE_SUBJECT_MAX;
export const WRITING_BODY_MAX = TEMPLATE_BODY_MAX;

const singleLine = (value: string) => !/[\r\n]/.test(value);

export const writingCheckRequestSchema = z.object({
  // A blank subject is meaningful: a follow-up replies in the previous thread.
  subject: z
    .string()
    .trim()
    .max(
      WRITING_SUBJECT_MAX,
      `Subject must be ${WRITING_SUBJECT_MAX} characters or fewer.`,
    )
    .refine(singleLine, "Subject must be a single line."),
  body: z
    .string()
    .trim()
    .max(
      WRITING_BODY_MAX,
      `Body must be ${WRITING_BODY_MAX} characters or fewer.`,
    )
    .refine(hasTemplateBodyContent, "Write a body first."),
  tone: z.enum(WRITING_TONES, { error: "Choose a tone." }),
});

export type WritingCheckInput = z.infer<typeof writingCheckRequestSchema>;

/**
 * Model output. Free of transforms: the AI SDK converts this schema to JSON
 * Schema, mirroring `lib/autofill/schema.ts` and `lib/import/extract.ts`.
 */
export const writingSuggestionSchema = z.object({
  subject: z.string(),
  body: z.string(),
});
