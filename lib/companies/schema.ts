import { z } from "zod";

import { parseLinkedInUrl } from "@/lib/import/linkedin";
import { LEAD_PRIORITIES } from "@/lib/leads/types";
import { paginationSchema } from "@/lib/pagination";
import { normalizeCompanySize } from "./size-bands";
import {
  optionalHttpUrlSchema,
} from "@/lib/validation/url";

const singleLine = (value: string) => !/[\r\n]/.test(value);

const nameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(200, "Name must be 200 characters or fewer.")
  .refine(singleLine, "Name must be a single line.");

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

/** Any way of writing a headcount, stored as its bucket; blank stores null. */
const companySize = nullableText(100).transform((value, context) => {
  if (!value) return value;
  const bucket = normalizeCompanySize(value);
  if (bucket === null) {
    context.addIssue({
      code: "custom",
      message: "Enter a number of employees, like 9 or 51-200.",
    });
    return z.NEVER;
  }
  return bucket;
});

/** A LinkedIn company page link; blank stores nothing. */
const companyLinkedIn = z
  .string()
  .trim()
  .transform((value, context) => {
    if (value === "") return null;
    const parsed = parseLinkedInUrl(value, "company");
    if (parsed.kind !== "company" || parsed.url === null || /\s/.test(value)) {
      context.addIssue({
        code: "custom",
        message:
          "Enter a LinkedIn company link like linkedin.com/company/name.",
      });
      return z.NEVER;
    }
    return parsed.url;
  })
  .nullable()
  .optional();

const optionalWebsite = optionalHttpUrlSchema
  .refine(
    (value) => value === null || new URL(value).hostname.includes("."),
    "Enter a website like acme.com.",
  )
  .nullable()
  .optional();

/** Ranked like a contact; null clears it. */
const prioritySchema = z.enum(LEAD_PRIORITIES).nullable().optional();

const listIdSchema = z.uuid("Choose a valid list.");

export const companyCreateSchema = z.object({
  name: nameSchema,
  website: optionalWebsite.transform((value) => value ?? null),
  location: nullableText(200).transform((value) => value ?? null),
  industry: nullableText(100).transform((value) => value ?? null),
  size: companySize.transform((value) => value ?? null),
  linkedin_url: companyLinkedIn.transform((value) => value ?? null),
  priority: prioritySchema,
  list_id: listIdSchema,
});

/** The hand-filled Add company body; tags are one comma-separated string. */
export const companyManualSchema = companyCreateSchema.extend({
  tags: z.string().trim().max(500, "Too many tags.").optional(),
});

/** Company fields only; list membership is changed through the list endpoints. */
export const companyUpdateSchema = z.object({
  name: nameSchema.optional(),
  website: optionalWebsite,
  location: nullableText(200),
  industry: nullableText(100),
  size: companySize,
  linkedin_url: companyLinkedIn,
  priority: prioritySchema,
  bio: nullableText(400),
});

export const companyListQuerySchema = z
  .object({
    list_id: z.uuid("Choose a valid list."),
    q: z.string().trim().max(100, "Search is too long.").optional(),
  })
  .extend(paginationSchema.shape);

// Tag schemas live in `lib/tags`; these aliases keep company call sites stable.
export {
  tagCreateSchema,
  tagLinkSchema as companyTagSchema,
} from "@/lib/tags/schema";
export type {
  TagCreateInput,
  TagLinkInput as CompanyTagInput,
} from "@/lib/tags/schema";

export type CompanyCreateInput = z.infer<typeof companyCreateSchema>;
export type CompanyUpdateInput = z.infer<typeof companyUpdateSchema>;
export type CompanyListQueryInput = z.infer<typeof companyListQuerySchema>;
