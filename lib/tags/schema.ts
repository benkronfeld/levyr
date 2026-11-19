/**
 * Tag request schemas shared by the tags UI and the route handlers.
 * Client-safe: no server-only imports.
 */

import { z } from "zod";

import { normalizeTagName } from "@/lib/companies/tags";
import { COLOR_NAMES } from "@/lib/lists/folder-color";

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

/** A palette name, or null to return to the automatic id-hash color. */
export const tagColorSchema = z.enum(COLOR_NAMES).nullable();

/** PATCH /api/tags/:id — color only; names are changed by create-or-get. */
export const tagColorUpdateSchema = z.object({
  color: tagColorSchema,
});

/** Links a tag to a lead or company. */
export const tagLinkSchema = z.object({
  tag_id: z.uuid("Choose a valid tag."),
});

export type TagCreateInput = z.infer<typeof tagCreateSchema>;
export type TagColorUpdateInput = z.infer<typeof tagColorUpdateSchema>;
export type TagLinkInput = z.infer<typeof tagLinkSchema>;
