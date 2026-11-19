import { supabaseAdmin } from "@/lib/supabase/admin";
import type { FolderColorName } from "@/lib/lists/folder-color";
import type { Folder, ListType } from "@/lib/lists/types";

const FOLDER_COLUMNS = "id,name,type,color,position";

/** The RPC's validation failure; anything else is an unexpected error. */
const REORDER_MISMATCH = "nav_reorder_mismatch";

/** Folders of one type, in effective sidebar order. Read-only. */
export async function listFolders(type: ListType): Promise<Folder[]> {
  const { data, error } = await supabaseAdmin()
    .from("folders")
    .select(FOLDER_COLUMNS)
    .eq("type", type)
    .order("position", { ascending: true, nullsFirst: false })
    .order("name", { ascending: true });

  if (error) throw new Error(`listFolders failed: ${error.message}`);
  return (data ?? []) as unknown as Folder[];
}

/**
 * Persists the complete folder order for one type as positions 0..n-1. Returns
 * false when the submitted ids are not exactly the current sibling set (the
 * RPC validates under a row lock); unexpected failures throw.
 */
export async function reorderFolders(
  type: ListType,
  ids: readonly string[],
): Promise<boolean> {
  const { error } = await supabaseAdmin().rpc("reorder_folders", {
    p_type: type,
    p_ids: ids,
  });

  if (error) {
    if (error.message.includes(REORDER_MISMATCH)) return false;
    throw new Error(`reorderFolders failed: ${error.message}`);
  }
  return true;
}

export async function createFolder(input: {
  name: string;
  type: ListType;
}): Promise<Folder> {
  const { data, error } = await supabaseAdmin()
    .from("folders")
    .insert({ name: input.name, type: input.type })
    .select(FOLDER_COLUMNS)
    .single();

  if (error) throw new Error(`createFolder failed: ${error.message}`);
  return data as unknown as Folder;
}

/**
 * Updates a folder's name and/or color. Omitted fields are left untouched, so
 * `{ color: null }` clears a stored color while `{}`-like no-op updates never
 * reach this layer (the route schema requires at least one field). Returns null
 * when the id does not exist.
 */
export async function updateFolder(
  id: string,
  input: { name?: string; color?: FolderColorName | null },
): Promise<Folder | null> {
  const patch: { name?: string; color?: FolderColorName | null } = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.color !== undefined) patch.color = input.color;

  const { data, error } = await supabaseAdmin()
    .from("folders")
    .update(patch)
    .eq("id", id)
    .select(FOLDER_COLUMNS)
    .maybeSingle();

  if (error) throw new Error(`updateFolder failed: ${error.message}`);
  return (data as unknown as Folder | null) ?? null;
}

/**
 * Deletes a folder; false when the id does not exist. The `lists.folder_id`
 * foreign key is `on delete set null`, so its lists simply become unfiled.
 */
export async function deleteFolder(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("folders")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`deleteFolder failed: ${error.message}`);
  return data !== null;
}
