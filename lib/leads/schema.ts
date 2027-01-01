import { z } from "zod";

import { isForeignNumber } from "@/lib/leads/format-input";
import { parseLinkedInUrl } from "@/lib/import/linkedin";
import { LEAD_PRIORITIES } from "@/lib/leads/types";
import { paginationSchema } from "@/lib/pagination";
import { normalizeOptionalHttpUrl } from "@/lib/validation/url";

const singleLine = (value: string) => !/[\r\n]/.test(value);

const fullNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(200, "Name must be 200 characters or fewer.")
  .refine(singleLine, "Name must be a single line.");

/**
 * A valid, lowercased address, or null when the field is left blank. The email
 * is optional: a contact may be reachable only on LinkedIn. A blank string is
 * stored as NULL so the unique constraint never collides on empty values.
 */
const emailSchema = z
  .string()
  .trim()
  .transform((value) => value.toLowerCase())
  .refine(
    (value) =>
      value === "" ||
      (value.length <= 320 && z.email().safeParse(value).success),
    "Enter a valid email address.",
  )
  .transform((value) => (value === "" ? null : value));

/** Any usual way of writing a US number, stored as (123) 456-7890. */
const phoneSchema = z
  .string()
  .trim()
  .transform((value, context) => {
    if (value === "") return null;
    const digits = value.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
    if (
      isForeignNumber(value) ||
      !/^[\d\s().+-]+$/.test(value) ||
      digits.length !== 10
    ) {
      context.addIssue({
        code: "custom",
        message: "Enter a phone number like (555) 123-4567.",
      });
      return z.NEVER;
    }
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  })
  .nullable()
  .optional();

/** A LinkedIn profile link; blank stores nothing. */
const linkedinSchema = z
  .string()
  .trim()
  .transform((value, context) => {
    if (value === "") return null;
    const isProfile = parseLinkedInUrl(value, "profile").kind === "profile";
    if (!isProfile) {
      context.addIssue({
        code: "custom",
        message: "Enter a LinkedIn profile link like linkedin.com/in/name.",
      });
      return z.NEVER;
    }
    return normalizeOptionalHttpUrl(value);
  })
  .nullable()
  .optional();

/**
 * Optional text. Omitted stays undefined (PATCH leaves it untouched); null or
 * an empty string become null (create stores NULL).
 */
const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer.`)
    .refine(singleLine, "Must be a single line.")
    .nullable()
    .optional()
    .transform((value) => (value === "" ? null : value));

/** Null clears the ranking; omitted leaves it untouched. */
const prioritySchema = z.enum(LEAD_PRIORITIES).nullable();

export const listIdsSchema = z
  .array(z.uuid("Choose a valid list."))
  .min(1, "Choose at least one list.")
  .max(50, "A lead can be in at most 50 lists.")
  .refine((ids) => new Set(ids).size === ids.length, "Lists must be unique.");

export const leadCreateSchema = z.object({
  full_name: fullNameSchema,
  email: emailSchema.nullable().optional().default(null),
  linkedin_url: linkedinSchema.transform((value) => value ?? null),
  company: nullableText(200).transform((value) => value ?? null),
  job_title: nullableText(200).transform((value) => value ?? null),
  location: nullableText(200).transform((value) => value ?? null),
  phone: phoneSchema.transform((value) => value ?? null),
  priority: prioritySchema.optional().default(null),
  list_ids: listIdsSchema,
});

/** Add contact: a contact typed by hand always names a company. */
export const leadManualSchema = leadCreateSchema.extend({
  company: z
    .string({ error: "Enter a company." })
    .trim()
    .min(1, "Enter a company.")
    .max(200, "Must be 200 characters or fewer.")
    .refine(singleLine, "Must be a single line."),
});

/** Every field optional; when `list_ids` is present it must stay non-empty. */
export const leadUpdateSchema = z.object({
  full_name: fullNameSchema.optional(),
  email: emailSchema.nullable().optional(),
  linkedin_url: linkedinSchema,
  company: nullableText(200),
  job_title: nullableText(200),
  location: nullableText(200),
  phone: phoneSchema,
  priority: prioritySchema.optional(),
  list_ids: listIdsSchema.optional(),
  bio: nullableText(400),
});

export const leadListQuerySchema = z
  .object({
    list_id: z.uuid("Choose a valid list."),
    q: z.string().trim().max(100, "Search is too long.").optional(),
  })
  .extend(paginationSchema.shape);

export type LeadCreateInput = z.infer<typeof leadCreateSchema>;
export type LeadManualInput = z.infer<typeof leadManualSchema>;
export type LeadUpdateInput = z.infer<typeof leadUpdateSchema>;
export type LeadListQueryInput = z.infer<typeof leadListQuerySchema>;
