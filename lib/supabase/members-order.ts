import "server-only";

import type { MemberAnchor } from "@/lib/lists/member-order-schema";
import { moveIdAfter, moveIdBefore } from "@/lib/lists/reorder";
import type { ListType } from "@/lib/lists/types";
import { supabaseAdmin } from "@/lib/supabase/admin";

/** Result of a reorder attempt; the route maps the failures to 404/400. */
export type ReorderMembersResult =
  | { ok: true }
  | { ok: false; error: "list_not_found" | "invalid_request" };

interface MembershipTable {
  table: "lead_list_members" | "company_list_members";
  memberColumn: "lead_id" | "company_id";
  memberTable: "leads" | "companies";
}

/** The membership table, member column, and parent table follow the list type. */
function membershipFor(type: ListType): MembershipTable {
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

async function getListType(listId: string): Promise<ListType | null> {
  const { data, error } = await supabaseAdmin()
    .from("lists")
    .select("id,type")
    .eq("id", listId)
    .maybeSingle();

  if (error) throw new Error(`getListType failed: ${error.message}`);
  if (data === null) return null;
  return (data as unknown as { type: ListType }).type;
}

/** PostgREST caps an un-ranged response at 1,000 rows by default. */
const MEMBER_PAGE_SIZE = 1000;

/**
 * Every member id of one list in effective display order:
 * `position asc nulls last, created_at desc, id desc`.
 *
 * The parent row supplies `created_at` and `id`; the membership row supplies
 * `position`, so the parent is embedded purely for the secondary sort. Pages
 * are read with a stable order until the list is exhausted.
 */
async function listMembershipIds(
  listId: string,
  type: ListType,
): Promise<string[]> {
  const { table, memberColumn, memberTable } = membershipFor(type);
  const ids: string[] = [];

  for (let offset = 0; ; offset += MEMBER_PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from(table)
      .select(`${memberColumn},${memberTable}!inner(id,created_at)`)
      .eq("list_id", listId)
      .order("position", { ascending: true, nullsFirst: false })
      // `table(column)` sorts the membership rows by the parent's column;
      // `referencedTable` would only sort inside the embed.
      .order(`${memberTable}(created_at)`, { ascending: false })
      .order(`${memberTable}(id)`, { ascending: false })
      .range(offset, offset + MEMBER_PAGE_SIZE - 1);

    if (error) {
      throw new Error(`listMembershipIds failed: ${error.message}`);
    }

    const rows = (data ?? []) as unknown as Record<string, string>[];
    for (const row of rows) ids.push(row[memberColumn]);
    if (rows.length < MEMBER_PAGE_SIZE) return ids;
  }
}

/**
 * Moves one member to the requested anchor and rewrites the whole list's
 * positions through `reorder_list_members`.
 *
 * A missing list is `list_not_found` (404). A moved or anchor id that is not a
 * current member is `invalid_request` (400); ids are validated against the
 * loaded set before the RPC, whose own set check is the concurrency guard.
 */
export async function reorderListMembers(
  listId: string,
  movedId: string,
  anchor: MemberAnchor,
): Promise<ReorderMembersResult> {
  const type = await getListType(listId);
  if (type === null) return { ok: false, error: "list_not_found" };

  const ids = await listMembershipIds(listId, type);
  const anchorId = "beforeId" in anchor ? anchor.beforeId : anchor.afterId;

  if (!ids.includes(movedId) || !ids.includes(anchorId)) {
    return { ok: false, error: "invalid_request" };
  }

  let next: string[];
  try {
    next =
      "beforeId" in anchor
        ? moveIdBefore(ids, movedId, anchor.beforeId)
        : moveIdAfter(ids, movedId, anchor.afterId);
  } catch {
    // Defensive: the membership checks above already cover both ids.
    return { ok: false, error: "invalid_request" };
  }

  const { error } = await supabaseAdmin().rpc("reorder_list_members", {
    p_list_id: listId,
    p_member_ids: next,
  });

  if (error) {
    // The list or its membership set changed between the load and the RPC.
    if (error.code === "P0002") {
      return { ok: false, error: "list_not_found" };
    }
    if (error.code === "22023") {
      return { ok: false, error: "invalid_request" };
    }
    throw new Error(`reorderListMembers failed: ${error.message}`);
  }

  return { ok: true };
}
