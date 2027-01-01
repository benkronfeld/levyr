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

/** PATCH /api/tags/:id — renames the tag, recolors it, or both. */
export const tagUpdateSchema = z
  .object({
    name: tagNameSchema.optional(),
    color: tagColorSchema.optional(),
  })
  .refine(
    (value) => value.name !== undefined || value.color !== undefined,
    "Enter a name or a color.",
  );

/** Links a tag to a lead or company. */
export const tagLinkSchema = z.object({
  tag_id: z.uuid("Choose a valid tag."),
});

export type TagCreateInput = z.infer<typeof tagCreateSchema>;
export type TagUpdateInput = z.infer<typeof tagUpdateSchema>;
export type TagLinkInput = z.infer<typeof tagLinkSchema>;
