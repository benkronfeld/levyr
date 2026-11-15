import { supabaseAdmin } from "@/lib/supabase/admin";
import type { Folder, ListType } from "@/lib/lists/types";

const FOLDER_COLUMNS = "id,name,type";

/** Folders of one type, sorted by name. Read-only. */
export async function listFolders(type: ListType): Promise<Folder[]> {
  const { data, error } = await supabaseAdmin()
    .from("folders")
    .select(FOLDER_COLUMNS)
    .eq("type", type)
    .order("name", { ascending: true });

  if (error) throw new Error(`listFolders failed: ${error.message}`);
  return (data ?? []) as unknown as Folder[];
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

/** Renames a folder; null when the id does not exist. */
export async function updateFolder(
  id: string,
  input: { name: string },
): Promise<Folder | null> {
  const { data, error } = await supabaseAdmin()
    .from("folders")
    .update({ name: input.name })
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
