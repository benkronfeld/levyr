import "server-only";

import { completeLocation } from "@/lib/location/complete";
import type { LeadCreateInput, LeadUpdateInput } from "@/lib/leads/schema";
import {
  deriveSendingStatus,
  pickLatestEnrollment,
  type EnrollmentRow,
  type EnrollmentStatus,
} from "@/lib/leads/status";
import type { LeadPage, LeadPriority, LeadRow } from "@/lib/leads/types";
import {
  sanitizeSearchTerm,
} from "@/lib/lists/search";
import { searchLeads } from "@/lib/lists/table-search";
import { pageRange, totalPages } from "@/lib/pagination";
import {
  DataError,
  isForeignKeyViolation,
  isLeadDeleteBlocked,
  isUniqueViolation,
} from "@/lib/supabase/pg-errors";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { selectInBatches } from "@/lib/supabase/batch";

const LEAD_COLUMNS =
  "id,full_name,email,linkedin_url,company,job_title,location,phone,priority,bio,created_at";

/** The lead columns before memberships and sending status are attached. */
interface LeadBaseRow {
  id: string;
  full_name: string;
  email: string | null;
  linkedin_url: string | null;
  company: string | null;
  job_title: string | null;
  location: string | null;
  phone: string | null;
  priority: LeadPriority | null;
  bio: string | null;
  created_at: string;
}

interface MembershipRow {
  lead_id: string;
  list_id: string;
}

interface EnrollmentDbRow {
  id: string;
  lead_id: string;
  status: EnrollmentStatus;
  created_at: string;
}


/** PostgREST caps a response at 1,000 rows. */
const SEARCH_READ_SIZE = 1_000;
/** Only what a search reads, so a whole list stays quick to fetch. */
const SEARCH_COLUMNS =
  "id,full_name,email,phone,company,job_title,location,priority,created_at," +
  "enrollments(id,status,created_at)";

type SearchRow = Pick<
  LeadBaseRow,
  | "id"
  | "full_name"
  | "email"
  | "phone"
  | "company"
  | "job_title"
  | "location"
  | "priority"
> & { enrollments: EnrollmentRow[] | null };

export interface ListLeadsParams {
  listId: string;
  /** Raw search box value; sanitized here. */
  q?: string | null;
  page: number;
  pageSize: number;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

/** Every membership for these leads, batched and paged. */
function readLeadMemberships(
  leadIds: readonly string[],
): Promise<MembershipRow[]> {
  return selectInBatches<MembershipRow>(
    leadIds,
    "hydrateLeads",
    (batch, from, to) =>
      supabaseAdmin()
        .from("lead_list_members")
        .select("lead_id,list_id")
        .in("lead_id", batch)
        .order("lead_id")
        .order("list_id")
        .range(from, to),
  );
}

/** Every enrollment for these leads, batched and paged. */
function readLeadEnrollments(
  leadIds: readonly string[],
): Promise<EnrollmentDbRow[]> {
  return selectInBatches<EnrollmentDbRow>(
    leadIds,
    "hydrateLeads",
    (batch, from, to) =>
      supabaseAdmin()
        .from("enrollments")
        .select("id,lead_id,status,created_at")
        .in("lead_id", batch)
        .order("id")
        .range(from, to),
  );
}

/**
 * Attaches `list_ids` and the derived `sending_status` to a page of lead rows
 * using two batched queries rather than per-row lookups.
 */
async function hydrateLeads(
  rows: readonly LeadBaseRow[],
): Promise<LeadRow[]> {
  if (rows.length === 0) return [];

  const leadIds = rows.map((row) => row.id);

  const [memberships, enrollments] = await Promise.all([
    readLeadMemberships(leadIds),
    readLeadEnrollments(leadIds),
  ]);

  const listIdsByLead = new Map<string, string[]>();
  for (const row of memberships) {
    const current = listIdsByLead.get(row.lead_id);
    if (current === undefined) listIdsByLead.set(row.lead_id, [row.list_id]);
    else current.push(row.list_id);
  }

  const enrollmentsByLead = new Map<string, EnrollmentRow[]>();
  for (const row of enrollments) {
    const enrollment: EnrollmentRow = {
      id: row.id,
      status: row.status,
      created_at: row.created_at,
    };
    const current = enrollmentsByLead.get(row.lead_id);
    if (current === undefined) enrollmentsByLead.set(row.lead_id, [enrollment]);
    else current.push(enrollment);
  }

  return rows.map((row) => ({
    id: row.id,
    full_name: row.full_name,
    email: row.email,
    linkedin_url: row.linkedin_url,
    company: row.company,
    job_title: row.job_title,
    location: row.location,
    phone: row.phone,
    priority: row.priority,
    bio: row.bio,
    created_at: row.created_at,
    list_ids: [...(listIdsByLead.get(row.id) ?? [])].sort(),
    sending_status: deriveSendingStatus(
      pickLatestEnrollment(enrollmentsByLead.get(row.id) ?? []),
    ),
  }));
}

/**
 * One page of leads in a list in the effective order:
 * `position asc nulls last, created_at desc, id desc`. A list that has never
 * been manually reordered has all positions null, so it stays newest first.
 * A search reads the whole list and matches it here (`lib/lists/table-search.ts`),
 * since what a term means depends on every row. The deterministic tiebreak
 * keeps pages from overlapping.
 */
export async function listLeads({
  listId,
  q,
  page,
  pageSize,
}: ListLeadsParams): Promise<LeadPage> {
  const { from, to } = pageRange(page, pageSize);
  const term = sanitizeSearchTerm(q ?? "");

  // Read from the membership side: `position` lives there, and ordering an
  // embedded table would only sort the embed, not the leads.
  const members = (columns: string) =>
    supabaseAdmin()
      .from("lead_list_members")
      .select(`position,leads!inner(${columns})`, { count: "exact" })
      .eq("list_id", listId)
      .order("position", { ascending: true, nullsFirst: false })
      .order("leads(created_at)", { ascending: false })
      .order("leads(id)", { ascending: false });

  let leads: LeadRow[];
  let total: number;

  if (term === null) {
    const { data, error, count } = await members(LEAD_COLUMNS).range(from, to);
    if (error) throw repositoryError("listLeads", error.message);

    const rows = (data ?? []) as unknown as { leads: LeadBaseRow }[];
    leads = await hydrateLeads(rows.map((member) => member.leads));
    total = count ?? 0;
  } else {
    const all: SearchRow[] = [];
    for (let start = 0; ; start += SEARCH_READ_SIZE) {
      const { data, error } = await members(SEARCH_COLUMNS).range(
        start,
        start + SEARCH_READ_SIZE - 1,
      );
      if (error) throw repositoryError("listLeads", error.message);

      const rows = (data ?? []) as unknown as { leads: SearchRow }[];
      all.push(...rows.map((member) => member.leads));
      if (rows.length < SEARCH_READ_SIZE) break;
    }

    const found = searchLeads(
      all.map((row) => ({
        ...row,
        sending_status: deriveSendingStatus(
          pickLatestEnrollment(row.enrollments ?? []),
        ),
      })),
      term,
    );
    const ids = found.slice(from, to + 1).map((row) => row.id);
    const byId = new Map(
      (await listLeadsByIds(ids)).map((lead) => [lead.id, lead]),
    );
    leads = ids.flatMap((id) => byId.get(id) ?? []);
    total = found.length;
  }

  return {
    leads,
    page,
    page_size: pageSize,
    total,
    total_pages: totalPages(total, pageSize),
  };
}

/** These leads, hydrated in batches; unknown ids are left out. */
export async function listLeadsByIds(
  ids: readonly string[],
): Promise<LeadRow[]> {
  const rows = await selectInBatches<LeadBaseRow>(
    ids,
    "listLeadsByIds",
    (batch, from, to) =>
      supabaseAdmin()
        .from("leads")
        .select(LEAD_COLUMNS)
        .in("id", batch)
        .order("id")
        .range(from, to),
  );
  return hydrateLeads(rows);
}

/** A single lead with memberships and derived sending status, or null. */
export async function getLead(id: string): Promise<LeadRow | null> {
  const { data, error } = await supabaseAdmin()
    .from("leads")
    .select(LEAD_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw repositoryError("getLead", error.message);
  if (data === null) return null;

  const [lead] = await hydrateLeads([data as unknown as LeadBaseRow]);
  return lead ?? null;
}

/**
 * Every provided list must exist and hold leads. The companies audience is a
 * separate type, so a company list is rejected the same as a missing one.
 */
async function assertLeadLists(listIds: readonly string[]): Promise<void> {
  const uniqueIds = [...new Set(listIds)];
  if (uniqueIds.length === 0) throw new DataError("invalid_list");

  const { data, error } = await supabaseAdmin()
    .from("lists")
    .select("id")
    .in("id", uniqueIds)
    .eq("type", "leads");

  if (error) throw repositoryError("assertLeadLists", error.message);

  const found = new Set(
    ((data ?? []) as unknown as { id: string }[]).map((row) => row.id),
  );
  if (found.size !== uniqueIds.length) throw new DataError("invalid_list");
}

/**
 * A duplicate email may still belong to a lead that was removed from every
 * list and never entered a sequence — an orphan left behind by list-membership
 * removal or a deleted list. The list-scoped UI cannot reach such a row, but it
 * still reserves the address. Adoption lets the add succeed anyway: the
 * submitted fields overwrite the orphan, its creation time resets, and it joins
 * the requested lists, so the contact starts over. A lead that is in any list,
 * or has any enrollment (it was contacted), keeps the duplicate error.
 */
async function adoptOrphanLead(
  input: LeadCreateInput,
): Promise<LeadRow | null> {
  if (input.email === null) return null;

  const { data: existing, error } = await supabaseAdmin()
    .from("leads")
    .select("id")
    .eq("email", input.email)
    .maybeSingle();

  if (error) throw repositoryError("createLead", error.message);
  if (existing === null) return null;

  const leadId = (existing as unknown as { id: string }).id;
  const [memberships, enrollments] = await Promise.all([
    supabaseAdmin()
      .from("lead_list_members")
      .select("lead_id")
      .eq("lead_id", leadId)
      .limit(1),
    supabaseAdmin()
      .from("enrollments")
      .select("id")
      .eq("lead_id", leadId)
      .limit(1),
  ]);

  if (memberships.error) {
    throw repositoryError("createLead", memberships.error.message);
  }
  if (enrollments.error) {
    throw repositoryError("createLead", enrollments.error.message);
  }
  if ((memberships.data ?? []).length > 0) return null;
  if ((enrollments.data ?? []).length > 0) return null;

  // Update the fields before joining lists: if this fails, the row is still a
  // member-less orphan and a retry can adopt it again. Joining first would make
  // it unadoptable while keeping the stale fields.
  const { error: updateError } = await supabaseAdmin()
    .from("leads")
    .update({
      full_name: input.full_name,
      email: input.email,
      linkedin_url: input.linkedin_url,
      company: input.company,
      job_title: input.job_title,
      location: input.location,
      phone: input.phone,
      priority: input.priority,
      created_at: new Date().toISOString(),
    })
    .eq("id", leadId);

  if (updateError) throw repositoryError("createLead", updateError.message);

  // A separate write so adoption still works before the company-link migration
  // is applied: then the column is missing and there is no link to clear.
  const { error: unlinkError } = await supabaseAdmin()
    .from("leads")
    .update({ company_id: null })
    .eq("id", leadId);

  if (unlinkError && !["PGRST204", "42703"].includes(unlinkError.code)) {
    throw repositoryError("createLead", unlinkError.message);
  }

  const { error: membershipError } = await supabaseAdmin()
    .from("lead_list_members")
    .upsert(
      input.list_ids.map((listId) => ({ lead_id: leadId, list_id: listId })),
      { onConflict: "lead_id,list_id", ignoreDuplicates: true },
    );

  if (membershipError) {
    if (isForeignKeyViolation(membershipError)) {
      throw new DataError("invalid_list");
    }
    throw repositoryError("createLead", membershipError.message);
  }

  const lead = await getLead(leadId);
  if (lead === null) {
    throw new Error("createLead failed: adopted lead could not be read back");
  }
  return lead;
}

/** Inserts the lead, then its list memberships; a failed membership insert undoes the lead. */
export async function createLead(
  input: LeadCreateInput,
  /** The CSV import validates its one list up front and skips the per-row read. */
  options: { skipListCheck?: boolean; locationResolved?: boolean } = {},
): Promise<LeadRow> {
  if (options.skipListCheck !== true) {
    await assertLeadLists(input.list_ids);
  }

  // A lone city is completed, whoever wrote it. Adoption below gets it too.
  // The CSV import completes cities itself, within its own time limit.
  if (options.locationResolved !== true) {
    input = {
      ...input,
      location: await completeLocation(input.location, {
        context: input.company,
        unresolved: "keep",
      }),
    };
  }

  const { data, error } = await supabaseAdmin()
    .from("leads")
    .insert({
      full_name: input.full_name,
      email: input.email,
      linkedin_url: input.linkedin_url,
      company: input.company,
      job_title: input.job_title,
      location: input.location,
      phone: input.phone,
      priority: input.priority,
    })
    .select("id")
    .single();

  if (error) {
    if (isUniqueViolation(error)) {
      const adopted = await adoptOrphanLead(input);
      if (adopted !== null) return adopted;
      throw new DataError("duplicate_email");
    }
    throw repositoryError("createLead", error.message);
  }

  const leadId = (data as unknown as { id: string }).id;
  const memberships = [...new Set(input.list_ids)].map((listId) => ({
    lead_id: leadId,
    list_id: listId,
  }));

  // Idempotent: a concurrent adoption may have written the same membership,
  // and that must not surface as a failure that deletes the lead.
  const { error: membershipError } = await supabaseAdmin()
    .from("lead_list_members")
    .upsert(memberships, {
      onConflict: "lead_id,list_id",
      ignoreDuplicates: true,
    });

  if (membershipError) {
    // Best effort: leave no lead behind when its memberships could not be saved.
    const { error: cleanupError } = await supabaseAdmin()
      .from("leads")
      .delete()
      .eq("id", leadId);
    if (cleanupError) {
      console.error("createLead cleanup failed:", cleanupError.message);
    }
    // A list deleted between validation and this insert is a client error.
    if (isForeignKeyViolation(membershipError)) {
      throw new DataError("invalid_list");
    }
    throw repositoryError("createLead", membershipError.message);
  }

  const lead = await getLead(leadId);
  if (lead === null) {
    throw new Error("createLead failed: inserted lead could not be read back");
  }
  return lead;
}

async function leadExists(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("leads")
    .select("id")
    .eq("id", id)
    .maybeSingle();

  if (error) throw repositoryError("leadExists", error.message);
  return data !== null;
}

/**
 * Updates the provided fields and reconciles memberships when `list_ids` is
 * present. Missing memberships are added before removed ones are deleted, so a
 * failure never leaves the lead with no lists.
 */
export async function updateLead(
  id: string,
  input: LeadUpdateInput,
): Promise<LeadRow | null> {
  // Reject a bad audience before touching the lead, so an invalid list id
  // cannot leave the field update applied but the memberships rejected.
  if (input.list_ids !== undefined) await assertLeadLists(input.list_ids);

  const patch: Record<string, string | null> = {};
  if (input.full_name !== undefined) patch.full_name = input.full_name;
  if (input.email !== undefined) patch.email = input.email;
  if (input.linkedin_url !== undefined) patch.linkedin_url = input.linkedin_url;
  if (input.company !== undefined) patch.company = input.company;
  if (input.job_title !== undefined) patch.job_title = input.job_title;
  if (input.location !== undefined) {
    patch.location = await completeLocation(input.location, {
      context: input.company,
      unresolved: "keep",
    });
  }
  if (input.phone !== undefined) patch.phone = input.phone;
  if (input.priority !== undefined) patch.priority = input.priority;
  if (input.bio !== undefined) patch.bio = input.bio;

  if (Object.keys(patch).length > 0) {
    const { data, error } = await supabaseAdmin()
      .from("leads")
      .update(patch)
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) {
      if (isUniqueViolation(error)) throw new DataError("duplicate_email");
      throw repositoryError("updateLead", error.message);
    }
    if (data === null) return null;
  } else if (!(await leadExists(id))) {
    return null;
  }

  if (input.list_ids !== undefined) {
    const { data: currentRows, error: currentError } = await supabaseAdmin()
      .from("lead_list_members")
      .select("list_id")
      .eq("lead_id", id);

    if (currentError) {
      throw repositoryError("updateLead", currentError.message);
    }

    const requested = new Set(input.list_ids);
    const current = new Set(
      ((currentRows ?? []) as unknown as { list_id: string }[]).map(
        (row) => row.list_id,
      ),
    );
    const toAdd = [...requested].filter((listId) => !current.has(listId));
    const toRemove = [...current].filter((listId) => !requested.has(listId));

    if (toAdd.length > 0) {
      // Idempotent: a concurrent add of the same membership must not fail the
      // whole lead update.
      const { error: addError } = await supabaseAdmin()
        .from("lead_list_members")
        .upsert(
          toAdd.map((listId) => ({ lead_id: id, list_id: listId })),
          { onConflict: "lead_id,list_id", ignoreDuplicates: true },
        );

      if (addError) throw repositoryError("updateLead", addError.message);
    }

    if (toRemove.length > 0) {
      const { error: removeError } = await supabaseAdmin()
        .from("lead_list_members")
        .delete()
        .eq("lead_id", id)
        .in("list_id", toRemove);

      if (removeError) throw repositoryError("updateLead", removeError.message);
    }
  }

  return getLead(id);
}

/**
 * Adds every lead to every list in one upsert. Idempotent: an existing
 * membership is left alone.
 */
export async function addLeadsToLists(
  leadIds: readonly string[],
  listIds: readonly string[],
): Promise<void> {
  await assertLeadLists(listIds);

  const rows = leadIds.flatMap((leadId) =>
    listIds.map((listId) => ({ lead_id: leadId, list_id: listId })),
  );

  const { error } = await supabaseAdmin()
    .from("lead_list_members")
    .upsert(rows, { onConflict: "lead_id,list_id", ignoreDuplicates: true });

  if (error) {
    if (isForeignKeyViolation(error)) throw new DataError("member_not_found");
    throw repositoryError("addLeadsToLists", error.message);
  }
}

/** Removes every lead from every list in one statement. Idempotent. */
export async function removeLeadsFromLists(
  leadIds: readonly string[],
  listIds: readonly string[],
): Promise<void> {
  await assertLeadLists(listIds);

  const { error } = await supabaseAdmin()
    .from("lead_list_members")
    .delete()
    .in("lead_id", [...leadIds])
    .in("list_id", [...listIds]);

  if (error) throw repositoryError("removeLeadsFromLists", error.message);
}

/**
 * Applies one checkbox-style list edit: the checked lists are added, then the
 * unchecked ones are removed. Both writes are idempotent, and a list on only
 * one side is never named on the other. Adding first means a failure between
 * the two writes leaves the records in more lists, never fewer.
 */
export async function setLeadLists(
  leadIds: readonly string[],
  addListIds: readonly string[],
  removeListIds: readonly string[],
): Promise<void> {
  if (addListIds.length > 0) {
    await addLeadsToLists(leadIds, addListIds);
  }
  if (removeListIds.length > 0) {
    await removeLeadsFromLists(leadIds, removeListIds);
  }
}

export interface BulkDeleteResult {
  deleted: number;
  /** Leads already emailed in a sequence that has not completed. */
  blocked: number;
  failed: number;
}

/** Deletes each lead independently so one refusal cannot stop the batch. */
export async function deleteLeads(
  ids: readonly string[],
): Promise<BulkDeleteResult> {
  const settled = await Promise.allSettled(ids.map((id) => deleteLead(id)));
  const result: BulkDeleteResult = { deleted: 0, blocked: 0, failed: 0 };

  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      // Only rows that actually existed when deleted count; a row that was
      // already gone is neither a deletion nor a failure.
      if (outcome.value) result.deleted += 1;
    } else if (
      outcome.reason instanceof DataError &&
      outcome.reason.code === "lead_in_enrollments"
    ) {
      result.blocked += 1;
    } else {
      result.failed += 1;
    }
  }

  return result;
}

/**
 * Deletes a lead unless it has already been emailed in a sequence that has not
 * completed. A lead that was only picked for a draft or active audience (never
 * contacted) is removed from those sequences and then deleted. A completed
 * sequence's enrollment, messages, and events are kept with `lead_id` cleared
 * (`guard_lead_delete` + `on delete set null`), so its metrics do not change.
 */
export async function deleteLead(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("leads")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (isLeadDeleteBlocked(error) || isForeignKeyViolation(error)) {
      throw new DataError("lead_in_enrollments");
    }
    throw repositoryError("deleteLead", error.message);
  }

  return data !== null;
}
