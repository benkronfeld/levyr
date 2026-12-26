import { z } from "zod";

import { AUTOFILL_MAX_IDS } from "./types";

/** The POST /api/autofill body. */
export const autofillBodySchema = z.object({
  kind: z.enum(["leads", "companies"], {
    error: "Choose leads or companies.",
  }),
  ids: z
    .array(z.uuid("Choose a valid row."))
    .min(1, "Select at least one row.")
    .max(
      AUTOFILL_MAX_IDS,
      `Autofill at most ${AUTOFILL_MAX_IDS} rows at a time.`,
    ),
});

export type AutofillBody = z.infer<typeof autofillBodySchema>;

/**
 * Model output for a lead. Every field is nullable so the model can say "not
 * found". The AI SDK converts these schemas to JSON Schema, so keep them free
 * of transforms. Email is deliberately absent: it comes only from the finder
 * provider, never from the model.
 */
export const leadAutofillExtractionSchema = z.object({
  job_title: z.string().nullable(),
  company: z.string().nullable(),
  location: z.string().nullable(),
  linkedin_url: z.string().nullable(),
  company_domain: z.string().nullable(),
});

export type LeadAutofillExtraction = z.infer<
  typeof leadAutofillExtractionSchema
>;

/** Model output for a company. */
export const companyAutofillExtractionSchema = z.object({
  website: z.string().nullable(),
  location: z.string().nullable(),
  industry: z.string().nullable(),
  size: z.string().nullable(),
  /** Picked from the owner's existing tag names only. */
  tags: z.array(z.string()).nullable(),
});

export type CompanyAutofillExtraction = z.infer<
  typeof companyAutofillExtractionSchema
>;
