import { z } from "zod";

import { COLOR_NAMES } from "./folder-color";

const singleLine = (value: string) => !/[\r\n]/.test(value);

/** Folder and list names: trimmed, single-line, 1-100 characters. */
const nameSchema = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(100, "Name must be 100 characters or fewer.")
  .refine(singleLine, "Name must be a single line.");

export const listTypeSchema = z.enum(["leads", "companies"]);

const folderIdSchema = z.uuid("Choose a valid folder.").nullable();

/** A palette name, or null for automatic (id-hash) coloring. */
const folderColorSchema = z.enum(COLOR_NAMES).nullable();

export const folderCreateSchema = z.object({
  name: nameSchema,
  type: listTypeSchema,
});

export const folderUpdateSchema = z
  .object({
    name: nameSchema.optional(),
    color: folderColorSchema.optional(),
  })
  .refine(
    (value) => value.name !== undefined || value.color !== undefined,
    { message: "Provide a name or a color." },
  );

export const listCreateSchema = z.object({
  name: nameSchema,
  type: listTypeSchema,
  folder_id: folderIdSchema.optional(),
});

export const listUpdateSchema = z
  .object({
    name: nameSchema.optional(),
    folder_id: folderIdSchema.optional(),
  })
  .refine(
    (value) => value.name !== undefined || value.folder_id !== undefined,
    { message: "Provide a name or a folder." },
  );

export const listQuerySchema = z.object({
  type: listTypeSchema,
});

export const listMemberSchema = z.object({
  member_id: z.uuid("Choose a valid item."),
});

const bulkIdsSchema = z
  .array(z.uuid("Choose a valid item."))
  .min(1, "Choose at least one item.")
  .max(100, "Choose 100 or fewer items.")
  .refine((ids) => new Set(ids).size === ids.length, "Items must be unique.");

/** A complete sibling order; the server checks it against the live set. */
const reorderIdsSchema = z
  .array(z.uuid("Choose a valid item."))
  .min(1, "Choose at least one item.")
  .max(500, "Choose 500 or fewer items.")
  .refine((ids) => new Set(ids).size === ids.length, "Items must be unique.");

/** POST /api/folders/reorder — folders of one type. */
export const folderReorderSchema = z.object({
  type: listTypeSchema,
  ids: reorderIdsSchema,
});

/** POST /api/lists/reorder — lists in one folder, or unfiled when null. */
export const listReorderSchema = z.object({
  type: listTypeSchema,
  folder_id: z.uuid("Choose a valid folder.").nullable(),
  ids: reorderIdsSchema,
});

/** One action applied to a selection of leads or companies. */
export const bulkActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("delete"), ids: bulkIdsSchema }),
  z.object({
    action: z.literal("add_lists"),
    ids: bulkIdsSchema,
    list_ids: bulkIdsSchema,
  }),
  z.object({
    action: z.literal("remove_lists"),
    ids: bulkIdsSchema,
    list_ids: bulkIdsSchema,
  }),
]);

export type ListTypeValue = z.infer<typeof listTypeSchema>;
export type BulkActionInput = z.infer<typeof bulkActionSchema>;
export type FolderCreateInput = z.infer<typeof folderCreateSchema>;
export type FolderUpdateInput = z.infer<typeof folderUpdateSchema>;
export type ListCreateInput = z.infer<typeof listCreateSchema>;
export type ListUpdateInput = z.infer<typeof listUpdateSchema>;
export type ListQueryInput = z.infer<typeof listQuerySchema>;
export type ListMemberInput = z.infer<typeof listMemberSchema>;
export type FolderReorderInput = z.infer<typeof folderReorderSchema>;
export type ListReorderInput = z.infer<typeof listReorderSchema>;
