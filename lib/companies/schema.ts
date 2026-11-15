import { z } from "zod";

import { paginationSchema } from "@/lib/pagination";
import { normalizeTagName } from "@/lib/companies/tags";
import { optionalHttpUrlSchema } from "@/lib/validation/url";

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

const optionalWebsite = optionalHttpUrlSchema.nullable().optional();

const listIdSchema = z.uuid("Choose a valid list.");

export const companyCreateSchema = z.object({
  name: nameSchema,
  website: optionalWebsite.transform((value) => value ?? null),
  location: nullableText(200).transform((value) => value ?? null),
  size: nullableText(100).transform((value) => value ?? null),
  list_id: listIdSchema,
});

/** Company fields only; list membership is changed through the list endpoints. */
export const companyUpdateSchema = z.object({
  name: nameSchema.optional(),
  website: optionalWebsite,
  location: nullableText(200),
  size: nullableText(100),
});

export const companyListQuerySchema = z
  .object({
    list_id: z.uuid("Choose a valid list."),
    q: z.string().trim().max(100, "Search is too long.").optional(),
  })
  .extend(paginationSchema.shape);

export const tagNameSchema = z
  .string()
  .transform((value) => normalizeTagName(value))
  .refine(
    (value): value is string => value !== null,
    "Enter a tag name of 1-50 characters.",
  );

export const tagCreateSchema = z.object({
  name: tagNameSchema,
});

export const companyTagSchema = z.object({
  tag_id: z.uuid("Choose a valid tag."),
});

export type CompanyCreateInput = z.infer<typeof companyCreateSchema>;
export type CompanyUpdateInput = z.infer<typeof companyUpdateSchema>;
export type CompanyListQueryInput = z.infer<typeof companyListQuerySchema>;
export type TagCreateInput = z.infer<typeof tagCreateSchema>;
export type CompanyTagInput = z.infer<typeof companyTagSchema>;
