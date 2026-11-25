import { z } from "zod";

import { listIdsSchema } from "@/lib/leads/schema";

import { normalizeDomain, normalizeFullName } from "./domain";

const singleLine = (value: string) => !/[\r\n]/.test(value);

const fullNameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(200, "Name must be 200 characters or fewer.")
  .refine(singleLine, "Name must be a single line.")
  .transform(normalizeFullName);

const domainSchema = z
  .string()
  .trim()
  .min(1, "Enter a company domain.")
  .max(253, "Domain must be 253 characters or fewer.")
  .transform((value, ctx) => {
    const normalized = normalizeDomain(value);
    if (normalized === null) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a company domain like acme.com.",
      });
      return z.NEVER;
    }
    return normalized;
  });

export const finderSearchSchema = z.object({
  full_name: fullNameSchema,
  domain: domainSchema,
});

export const finderAddSchema = z.object({
  list_ids: listIdsSchema,
});

export const finderLookupIdSchema = z.uuid("That lookup no longer exists.");

export type FinderSearchInput = z.infer<typeof finderSearchSchema>;
export type FinderAddInput = z.infer<typeof finderAddSchema>;
