import "server-only";

import { groupListTree } from "@/lib/lists/tree";
import type { AudienceList, ListTree, ListType } from "@/lib/lists/types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { listFolders } from "@/lib/supabase/folders";
import { DataError } from "@/lib/supabase/pg-errors";

const LIST_COLUMNS = "id,name,type,folder_id,position";

/** The RPC's validation failure; anything else is an unexpected error. */
const REORDER_MISMATCH = "nav_reorder_mismatch";

/** Lists of one type, in effective sidebar order. */
export async function listLists(type: ListType): Promise<AudienceList[]> {
  const { data, error } = await supabaseAdmin()
    .from("lists")
    .select(LIST_COLUMNS)
    .eq("type", type)
    .order("position", { ascending: true, nullsFirst: false })
    .order("name", { ascending: true });

  if (error) throw new Error(`listLists failed: ${error.message}`);
  return (data ?? []) as unknown as AudienceList[];
}

/**
 * Persists the complete list order for one container (a folder id, or null for
 * unfiled) as positions 0..n-1. Returns false when the submitted ids are not
 * exactly the current sibling set; unexpected failures throw.
 */
export async function reorderLists(
  type: ListType,
  folderId: string | null,
  ids: readonly string[],
): Promise<boolean> {
  const { error } = await supabaseAdmin().rpc("reorder_lists", {
    p_type: type,
    p_folder_id: folderId,
    p_ids: ids,
  });

  if (error) {
    if (error.message.includes(REORDER_MISMATCH)) return false;
    throw new Error(`reorderLists failed: ${error.message}`);
  }
  return true;
}

/** The ids of one container, in the order the sidebar displays them. */
async function listIdsInContainer(
  type: ListType,
  folderId: string | null,
): Promise<string[]> {
  const query = supabaseAdmin()
    .from("lists")
    .select("id")
    .eq("type", type);

  const { data, error } = await (
    folderId === null ? query.is("folder_id", null) : query.eq("folder_id", folderId)
  )
    .order("position", { ascending: true, nullsFirst: false })
    .order("name", { ascending: true })
    .order("id", { ascending: true });

  if (error) throw new Error(`listIdsInContainer failed: ${error.message}`);
  return ((data ?? []) as unknown as { id: string }[]).map((row) => row.id);
}

/**
 * Refiles one list and persists the target container's complete order (which
 * includes the moved list) in one transaction; the source container is
 * renumbered in its existing order. Returns false when the ids are not exactly
 * the target set or the folder does not belong to the list's type.
 */
export async function moveList(input: {
  listId: string;
  folderId: string | null;
  ids: readonly string[];
}): Promise<boolean> {
  const { error } = await supabaseAdmin().rpc("move_list", {
    p_list_id: input.listId,
    p_folder_id: input.folderId,
    p_ids: input.ids,
  });

  if (error) {
    if (
      error.message.includes("nav_reorder_mismatch") ||
      error.message.includes("nav_folder_mismatch") ||
      error.message.includes("nav_list_missing")
    ) {
      return false;
    }
    throw new Error(`moveList failed: ${error.message}`);
  }
  return true;
}

export async function getList(id: string): Promise<AudienceList | null> {
  const { data, error } = await supabaseAdmin()
    .from("lists")
    .select(LIST_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`getList failed: ${error.message}`);
  return (data as unknown as AudienceList | null) ?? null;
}

/**
 * Member counts per list, keyed by list id. The membership rows are scanned
 * once for the whole tree (id only) and counted in JS; the single-user data
 * set is small enough that this beats one count query per list.
 */
async function listMemberCounts(
  type: ListType,
): Promise<Map<string, number>> {
  const table =
    type === "leads" ? "lead_list_members" : "company_list_members";
  const memberColumn = type === "leads" ? "lead_id" : "company_id";

  // PostgREST caps an un-ranged response (1,000 rows by default), so page
  // through with a stable order. The common case is a single request.
  const PAGE_SIZE = 1000;
  const counts = new Map<string, number>();

  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from(table)
      .select("list_id")
      .order("list_id")
      .order(memberColumn)
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) throw new Error(`listMemberCounts failed: ${error.message}`);

    const rows = (data ?? []) as unknown as { list_id: string }[];
    for (const row of rows) {
      counts.set(row.list_id, (counts.get(row.list_id) ?? 0) + 1);
    }
    if (rows.length < PAGE_SIZE) return counts;
  }
}

/**
 * Folders, lists, and per-list member counts fetched in parallel, then grouped
 * for the sidebar. Every list carries `member_count` so the panel can show the
 * quantity beside its name.
 */
export async function getListTree(type: ListType): Promise<ListTree> {
  const [folders, lists, counts] = await Promise.all([
    listFolders(type),
    listLists(type),
    listMemberCounts(type),
  ]);

  return groupListTree(
    folders,
    lists.map((list) => ({
      ...list,
      member_count: counts.get(list.id) ?? 0,
    })),
  );
}

/** Lists for the given ids, in effective sidebar order. Unknown ids are simply absent. */
export async function getListsByIds(ids: readonly string[]): Promise<AudienceList[]> {
  const uniqueIds = [...new Set(ids)];
  if (uniqueIds.length === 0) return [];

  const { data, error } = await supabaseAdmin()
    .from("lists")
    .select(LIST_COLUMNS)
    .in("id", uniqueIds)
    .order("position", { ascending: true, nullsFirst: false })
    .order("name", { ascending: true });

  if (error) throw new Error(`getListsByIds failed: ${error.message}`);
  return (data ?? []) as unknown as AudienceList[];
}

/**
 * A list may only be filed in a folder of its own type. A missing folder and a
 * type mismatch are indistinguishable to the caller: both are invalid_folder.
 */
async function assertFolderMatches(
  folderId: string,
  type: ListType,
): Promise<void> {
  const { data, error } = await supabaseAdmin()
    .from("folders")
    .select("id,type")
    .eq("id", folderId)
    .maybeSingle();

  if (error) throw new Error(`assertFolderMatches failed: ${error.message}`);

  const folder = data as unknown as { id: string; type: ListType } | null;
  if (folder === null || folder.type !== type) {
    throw new DataError("invalid_folder");
  }
}

export async function createList(input: {
  name: string;
  type: ListType;
  folder_id?: string | null;
}): Promise<AudienceList> {
  const folderId = input.folder_id ?? null;
  if (folderId !== null) await assertFolderMatches(folderId, input.type);

  const { data, error } = await supabaseAdmin()
    .from("lists")
    .insert({ name: input.name, type: input.type, folder_id: folderId })
    .select(LIST_COLUMNS)
    .single();

  if (error) throw new Error(`createList failed: ${error.message}`);
  return data as unknown as AudienceList;
}

/**
 * Renames and/or refiles a list; null when the id does not exist. `folder_id:
 * null` unfiles the list; omitting it leaves the folder unchanged. A folder
 * change goes through `move_list`, so both containers keep a clean order.
 */
export async function updateList(
  id: string,
  input: { name?: string; folder_id?: string | null },
): Promise<AudienceList | null> {
  const existing = await getList(id);
  if (existing === null) return null;

  if (input.folder_id !== undefined && input.folder_id !== null) {
    await assertFolderMatches(input.folder_id, existing.type);
  }

  const folderChanged =
    input.folder_id !== undefined && input.folder_id !== existing.folder_id;

  if (folderChanged) {
    const targetIds = await listIdsInContainer(existing.type, input.folder_id ?? null);
    const moved = await moveList({
      listId: id,
      folderId: input.folder_id ?? null,
      ids: [...targetIds, id],
    });
    if (!moved) throw new DataError("invalid_folder");
  }

  if (input.name !== undefined) {
    const { error } = await supabaseAdmin()
      .from("lists")
      .update({ name: input.name })
      .eq("id", id);

    if (error) throw new Error(`updateList failed: ${error.message}`);
  }

  if (folderChanged || input.name !== undefined) return getList(id);
  return existing;
}

/** Deletes a list; false when the id does not exist. Memberships cascade. */
export async function deleteList(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("lists")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) throw new Error(`deleteList failed: ${error.message}`);
  return data !== null;
}

/** The membership table and its member column follow the list's type. */
function membershipFor(type: ListType): {
  table: "lead_list_members" | "company_list_members";
  memberColumn: "lead_id" | "company_id";
  memberTable: "leads" | "companies";
} {
  return type === "leads"
    ? {
        table: "lead_list_members",
        memberColumn: "lead_id",
        memberTable: "leads",
      }
    : {
        table: "company_list_members",
        memberColumn: "company_id",
        memberTable: "companies",
      };
}

async function assertMemberExists(
  type: ListType,
  memberId: string,
): Promise<void> {
  const { memberTable } = membershipFor(type);
  const { data, error } = await supabaseAdmin()
    .from(memberTable)
    .select("id")
    .eq("id", memberId)
    .maybeSingle();

  if (error) throw new Error(`assertMemberExists failed: ${error.message}`);
  if (data === null) throw new DataError("member_not_found");
}

/**
 * Adds a lead or company to a list, idempotently. Returns the list's type so
 * the route can echo it back. Both missing rows are product-level 404s.
 */
export async function addListMember(
  listId: string,
  memberId: string,
): Promise<ListType> {
  const list = await getList(listId);
  if (list === null) throw new DataError("list_not_found");

  await assertMemberExists(list.type, memberId);

  const { table, memberColumn } = membershipFor(list.type);
  const { error } = await supabaseAdmin()
    .from(table)
    .upsert(
      { [memberColumn]: memberId, list_id: listId },
      { onConflict: `${memberColumn},list_id`, ignoreDuplicates: true },
    );

  if (error) throw new Error(`addListMember failed: ${error.message}`);
  return list.type;
}

/**
 * Removes a lead or company from a list. Idempotent: an absent membership is
 * not an error and the list's type is still returned. A missing list is a
 * list_not_found.
 */
export async function removeListMember(
  listId: string,
  memberId: string,
): Promise<ListType> {
  const list = await getList(listId);
  if (list === null) throw new DataError("list_not_found");

  const { table, memberColumn } = membershipFor(list.type);
  const { error } = await supabaseAdmin()
    .from(table)
    .delete()
    .eq("list_id", listId)
    .eq(memberColumn, memberId);

  if (error) throw new Error(`removeListMember failed: ${error.message}`);
  return list.type;
}
