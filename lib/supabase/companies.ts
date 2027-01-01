import "server-only";

import type {
  CompanyCreateInput,
  CompanyUpdateInput,
} from "@/lib/companies/schema";
import { completeLocation } from "@/lib/location/complete";
import type { CompanyPage, CompanyRow } from "@/lib/companies/types";
import {
  displayCompanySize,
  normalizeCompanySize,
} from "@/lib/companies/size-bands";
import { fetchCompanyLogoUrl } from "@/lib/companies/logo-service";
import type { LeadPriority } from "@/lib/leads/types";
import type { FolderColorName } from "@/lib/lists/folder-color";
import {
  sanitizeSearchTerm,
} from "@/lib/lists/search";
import { searchCompanies } from "@/lib/lists/table-search";
import { pageRange, totalPages } from "@/lib/pagination";
import { normalizeCompanyName } from "@/lib/profile/match";
import { selectInBatches } from "@/lib/supabase/batch";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getList } from "@/lib/supabase/lists";
import { DataError, isForeignKeyViolation } from "@/lib/supabase/pg-errors";
import { getTag } from "@/lib/supabase/tags";
import { compareTags, type Tag } from "@/lib/tags/types";

const COMPANY_FIELDS =
  "id,name,website,location,industry,size,linkedin_url,priority,bio,logo_url,created_at," +
  "company_tags(tag_id,tags(id,name,color))";

/** PostgREST caps a response at 1,000 rows; this read pages past it. */
const READ_PAGE_SIZE = 1_000;

interface TagRecord {
  id: string;
  name: string;
  color: string | null;
}

interface CompanyTagRecord {
  tag_id: string;
  tags: TagRecord | TagRecord[] | null;
}

interface CompanyRecord {
  id: string;
  name: string;
  website: string | null;
  location: string | null;
  industry: string | null;
  size: string | null;
  linkedin_url: string | null;
  priority: LeadPriority | null;
  bio: string | null;
  logo_url: string | null;
  created_at: string;
  company_tags: CompanyTagRecord[] | null;
}

function tagFromRecord(record: CompanyTagRecord): Tag | null {
  const tag = Array.isArray(record.tags) ? record.tags[0] : record.tags;
  if (tag === null || tag === undefined) return null;
  return {
    id: tag.id,
    name: tag.name,
    color: tag.color as FolderColorName | null,
  };
}

function hydrateCompany(record: CompanyRecord, listIds: readonly string[]): CompanyRow {
  const tagsById = new Map<string, Tag>();

  for (const row of record.company_tags ?? []) {
    const tag = tagFromRecord(row);
    if (tag !== null) tagsById.set(tag.id, tag);
  }

  return {
    id: record.id,
    name: record.name,
    website: record.website,
    location: record.location,
    industry: record.industry,
    size: displayCompanySize(record.size),
    linkedin_url: record.linkedin_url,
    priority: record.priority,
    bio: record.bio,
    logo_url: record.logo_url,
    created_at: record.created_at,
    tags: [...tagsById.values()].sort(compareTags),
    list_ids: [...new Set(listIds)].sort(),
  };
}

/**
 * All list memberships for the given companies, keyed by company id. A
 * company can be in many lists, so the list page must not infer `list_ids`
 * from the filtered join alone.
 */
async function getListIdsForCompanies(
  companyIds: readonly string[],
): Promise<Map<string, string[]>> {
  const ids = [...new Set(companyIds)];
  const result = new Map<string, string[]>();
  if (ids.length === 0) return result;

  const rows = await selectInBatches<{ company_id: string; list_id: string }>(
    ids,
    "getListIdsForCompanies",
    (batch, from, to) =>
      supabaseAdmin()
        .from("company_list_members")
        .select("company_id,list_id")
        .in("company_id", batch)
        .order("company_id")
        .order("list_id")
        .range(from, to),
  );

  for (const row of rows) {
    const current = result.get(row.company_id);
    if (current === undefined) result.set(row.company_id, [row.list_id]);
    else if (!current.includes(row.list_id)) current.push(row.list_id);
  }

  for (const listIds of result.values()) listIds.sort();
  return result;
}

export interface ListCompaniesInput {
  listId: string;
  q?: string | null;
  page: number;
  pageSize: number;
}

/**
 * One page of companies in a list in the effective order:
 * `position asc nulls last, created_at desc, id desc`. A list that has never
 * been manually reordered has all positions null, so it stays newest first.
 */
export async function listCompanies(
  input: ListCompaniesInput,
): Promise<CompanyPage> {
  const { from, to } = pageRange(input.page, input.pageSize);

  const term = input.q ? sanitizeSearchTerm(input.q) : null;

  // Read from the membership side: `position` lives there, and ordering an
  // embedded table would only sort the embed, not the companies.
  const members = (columns: string) =>
    supabaseAdmin()
      .from("company_list_members")
      .select(`position,companies!inner(${columns})`, { count: "exact" })
      .eq("list_id", input.listId)
      .order("position", { ascending: true, nullsFirst: false })
      .order("companies(created_at)", { ascending: false })
      .order("companies(id)", { ascending: false });

  let records: CompanyRecord[];
  let total: number;

  if (term === null) {
    const { data, error, count } = await members(COMPANY_FIELDS).range(from, to);
    if (error) throw new Error(`listCompanies failed: ${error.message}`);

    records = (
      (data ?? []) as unknown as { companies: CompanyRecord }[]
    ).map((member) => member.companies);
    total = count ?? 0;
  } else {
    // What a term means depends on every row, so the whole list is matched.
    const all: CompanyRecord[] = [];
    for (let start = 0; ; start += READ_PAGE_SIZE) {
      const { data, error } = await members(COMPANY_FIELDS).range(
        start,
        start + READ_PAGE_SIZE - 1,
      );
      if (error) throw new Error(`listCompanies failed: ${error.message}`);

      const rows = (data ?? []) as unknown as { companies: CompanyRecord }[];
      all.push(...rows.map((member) => member.companies));
      if (rows.length < READ_PAGE_SIZE) break;
    }

    const found = searchCompanies(
      all.map((record) => ({ ...record, ...hydrateCompany(record, []) })),
      term,
    );
    records = found.slice(from, to + 1);
    total = found.length;
  }
  const listIdsByCompany = await getListIdsForCompanies(
    records.map((record) => record.id),
  );

  const companies = records.map((record) =>
    hydrateCompany(record, listIdsByCompany.get(record.id) ?? []),
  );

  return {
    companies,
    page: input.page,
    page_size: input.pageSize,
    total,
    total_pages: totalPages(total, input.pageSize),
  };
}

/** Every company's name, and whether it is in any list. */
async function readCompanyNames(
  operation: string,
): Promise<{ id: string; name: string; listed: boolean }[]> {
  const rows: { id: string; name: string; listed: boolean }[] = [];
  for (let from = 0; ; from += READ_PAGE_SIZE) {
    const { data, error } = await supabaseAdmin()
      .from("companies")
      .select("id,name,company_list_members(list_id)")
      .order("id")
      .range(from, from + READ_PAGE_SIZE - 1);
    if (error) throw new Error(`${operation} failed: ${error.message}`);

    const page = (data ?? []) as unknown as {
      id: string;
      name: string;
      company_list_members: unknown[] | null;
    }[];
    for (const { id, name, company_list_members } of page) {
      rows.push({ id, name, listed: (company_list_members?.length ?? 0) > 0 });
    }
    if (page.length < READ_PAGE_SIZE) return rows;
  }
}

/**
 * Turns a row that only fed a company card into the company being added. What
 * the owner typed wins; a different website discards the old bio and logo.
 * Returns null when there is no such row.
 */
async function adoptUnlisted(
  input: CompanyCreateInput,
  logoUrl: string | null,
): Promise<CompanyRow | null> {
  const key = normalizeCompanyName(input.name);
  const found = (await readCompanyNames("adoptUnlisted")).find(
    (row) => !row.listed && normalizeCompanyName(row.name) === key,
  );
  if (key === "" || found === undefined) return null;

  const current = await getCompany(found.id);
  if (current === null) return null;
  const moved =
    Boolean(input.website) &&
    Boolean(current.website) &&
    input.website !== current.website;

  const { error } = await supabaseAdmin()
    .from("companies")
    .update({
      name: input.name,
      website: input.website || current.website,
      location: input.location || (moved ? null : current.location),
      industry: input.industry || (moved ? null : current.industry),
      size: normalizeCompanySize(input.size) ?? (moved ? null : current.size),
      linkedin_url:
        input.linkedin_url || (moved ? null : current.linkedin_url),
      priority: input.priority ?? current.priority,
      logo_url: logoUrl ?? (moved ? null : current.logo_url),
      created_at: new Date().toISOString(),
      ...(moved
        ? { bio: null, bio_sources: [], bio_generated_at: null }
        : {}),
    })
    .eq("id", found.id);
  if (error) throw new Error(`adoptUnlisted failed: ${error.message}`);

  await addCompaniesToLists([found.id], [input.list_id]);
  return getCompany(found.id);
}

/** Saved companies whose names match any of these, for the People table. */
export async function listCompaniesByName(
  names: readonly string[],
): Promise<CompanyRow[]> {
  const wanted = new Set(names.map(normalizeCompanyName));
  wanted.delete("");
  if (wanted.size === 0) return [];

  // One record per name is enough for a card, a listed one first.
  const chosen = new Map<string, { id: string; listed: boolean }>();
  for (const row of await readCompanyNames("listCompaniesByName")) {
    const key = normalizeCompanyName(row.name);
    if (!wanted.has(key)) continue;
    const held = chosen.get(key);
    if (held === undefined || (row.listed && !held.listed)) {
      chosen.set(key, row);
    }
  }
  const ids = [...chosen.values()].map((row) => row.id);
  if (ids.length === 0) return [];

  const [{ data, error }, listIdsByCompany] = await Promise.all([
    supabaseAdmin().from("companies").select(COMPANY_FIELDS).in("id", ids),
    getListIdsForCompanies(ids),
  ]);
  if (error) throw new Error(`listCompaniesByName failed: ${error.message}`);

  return ((data ?? []) as unknown as CompanyRecord[]).map((record) =>
    hydrateCompany(record, listIdsByCompany.get(record.id) ?? []),
  );
}

/** One hydrated company, or null when it does not exist. */
export async function getCompany(id: string): Promise<CompanyRow | null> {
  const { data, error } = await supabaseAdmin()
    .from("companies")
    .select(COMPANY_FIELDS)
    .eq("id", id)
    .maybeSingle();

  if (error) throw new Error(`getCompany failed: ${error.message}`);
  if (data === null) return null;

  const listIdsByCompany = await getListIdsForCompanies([id]);
  return hydrateCompany(
    data as unknown as CompanyRecord,
    listIdsByCompany.get(id) ?? [],
  );
}

export interface CreateCompanyOptions {
  /**
   * Resolve the website icon on create. Bulk import turns this off: one bounded
   * fetch per row would dominate the request, and the avatar already falls back
   * to the site's conventional `/favicon.ico` when `logo_url` is null.
   */
  resolveLogo?: boolean;
  /** The CSV import completes cities itself, within its own time limit. */
  locationResolved?: boolean;
}

/**
 * Creates the company and its first list membership. The list must exist and
 * belong to the companies audience. If the membership insert fails, the
 * company row is removed so no orphan is left behind.
 */
export async function createCompany(
  input: CompanyCreateInput,
  options: CreateCompanyOptions = {},
): Promise<CompanyRow> {
  const list = await getList(input.list_id);
  if (list === null) throw new DataError("list_not_found");
  if (list.type !== "companies") throw new DataError("invalid_list");

  if (options.locationResolved !== true) {
    input = {
      ...input,
      location: await completeLocation(input.location, {
        context: input.name,
        unresolved: "keep",
      }),
    };
  }

  const admin = supabaseAdmin();
  // Best effort: a missing or unreachable website leaves the avatar on initials.
  const logoUrl =
    options.resolveLogo === false
      ? null
      : await fetchCompanyLogoUrl(input.website);
  const adopted = await adoptUnlisted(input, logoUrl);
  if (adopted !== null) return adopted;

  const { data, error } = await admin
    .from("companies")
    .insert({
      name: input.name,
      website: input.website,
      location: input.location,
      industry: input.industry,
      size: normalizeCompanySize(input.size),
      linkedin_url: input.linkedin_url,
      priority: input.priority ?? null,
      logo_url: logoUrl,
    })
    .select("id")
    .single();

  if (error) throw new Error(`createCompany insert failed: ${error.message}`);

  const companyId = (data as { id?: string } | null)?.id;
  if (companyId === undefined) {
    throw new Error("createCompany could not read the new company id");
  }

  const { error: membershipError } = await admin
    .from("company_list_members")
    .insert({ company_id: companyId, list_id: input.list_id });

  if (membershipError) {
    // Best effort: the original failure is the one that matters, but a failed
    // cleanup leaves a stray company, so surface it instead of hiding it.
    const { error: cleanupError } = await admin
      .from("companies")
      .delete()
      .eq("id", companyId);
    if (cleanupError) {
      console.error("createCompany cleanup failed:", cleanupError.message);
    }
    throw new Error(
      `createCompany membership failed: ${membershipError.message}`,
    );
  }

  const company = await getCompany(companyId);
  if (company === null) {
    throw new Error("createCompany could not read the created company");
  }
  return company;
}

/** Updates the company's own fields only; membership is unchanged. */
export async function updateCompany(
  id: string,
  input: CompanyUpdateInput,
): Promise<CompanyRow | null> {
  const updates: {
    name?: string;
    website?: string | null;
    location?: string | null;
    industry?: string | null;
    size?: string | null;
    linkedin_url?: string | null;
    logo_url?: string | null;
    priority?: LeadPriority | null;
    bio?: string | null;
  } = {};

  if (input.bio !== undefined) updates.bio = input.bio;
  if (input.name !== undefined) updates.name = input.name;
  if (input.location !== undefined) {
    updates.location = await completeLocation(input.location, {
      context: input.name ?? input.website,
      unresolved: "keep",
    });
  }
  if (input.industry !== undefined) updates.industry = input.industry;
  if (input.size !== undefined) {
    updates.size = normalizeCompanySize(input.size);
  }
  if (input.priority !== undefined) updates.priority = input.priority;
  if (input.linkedin_url !== undefined) {
    updates.linkedin_url = input.linkedin_url;
  }

  if (input.website !== undefined) {
    updates.website = input.website;

    const { data, error } = await supabaseAdmin()
      .from("companies")
      .select("website,logo_url")
      .eq("id", id)
      .maybeSingle();

    if (error) throw new Error(`updateCompany lookup failed: ${error.message}`);
    if (data === null) return null;

    const current = data as { website: string | null; logo_url: string | null };
    // Re-resolve when the site changed, or when the previous attempt found no
    // icon (the site may have gained one since). An unchanged site with a
    // cached logo costs no extra request.
    if (current.website !== input.website || current.logo_url === null) {
      updates.logo_url = await fetchCompanyLogoUrl(input.website);
    }
  }

  if (Object.keys(updates).length > 0) {
    const { data, error } = await supabaseAdmin()
      .from("companies")
      .update(updates)
      .eq("id", id)
      .select("id")
      .maybeSingle();

    if (error) throw new Error(`updateCompany failed: ${error.message}`);
    if (data === null) return null;
  }

  return getCompany(id);
}

/**
 * Every provided list must exist and hold companies. The leads audience is a
 * separate type, so a lead list is rejected the same as a missing one.
 */
async function assertCompanyLists(listIds: readonly string[]): Promise<void> {
  const uniqueIds = [...new Set(listIds)];
  if (uniqueIds.length === 0) throw new DataError("invalid_list");

  const { data, error } = await supabaseAdmin()
    .from("lists")
    .select("id")
    .in("id", uniqueIds)
    .eq("type", "companies");

  if (error) throw new Error(`assertCompanyLists failed: ${error.message}`);

  const found = new Set(
    ((data ?? []) as unknown as { id: string }[]).map((row) => row.id),
  );
  if (found.size !== uniqueIds.length) throw new DataError("invalid_list");
}

/**
 * Adds every company to every list in one upsert. Idempotent: an existing
 * membership is left alone.
 */
export async function addCompaniesToLists(
  companyIds: readonly string[],
  listIds: readonly string[],
): Promise<void> {
  await assertCompanyLists(listIds);

  const rows = companyIds.flatMap((companyId) =>
    listIds.map((listId) => ({ company_id: companyId, list_id: listId })),
  );

  const { error } = await supabaseAdmin()
    .from("company_list_members")
    .upsert(rows, { onConflict: "company_id,list_id", ignoreDuplicates: true });

  if (error) {
    if (isForeignKeyViolation(error)) throw new DataError("member_not_found");
    throw new Error(`addCompaniesToLists failed: ${error.message}`);
  }
}

/** Removes every company from every list in one statement. Idempotent. */
export async function removeCompaniesFromLists(
  companyIds: readonly string[],
  listIds: readonly string[],
): Promise<void> {
  await assertCompanyLists(listIds);

  const { error } = await supabaseAdmin()
    .from("company_list_members")
    .delete()
    .in("company_id", [...companyIds])
    .in("list_id", [...listIds]);

  if (error) throw new Error(`removeCompaniesFromLists failed: ${error.message}`);
}

/**
 * Applies one checkbox-style list edit: the checked lists are added, then the
 * unchecked ones are removed. Both writes are idempotent, and a list on only
 * one side is never named on the other. Adding first means a failure between
 * the two writes leaves the records in more lists, never fewer.
 */
export async function setCompanyLists(
  companyIds: readonly string[],
  addListIds: readonly string[],
  removeListIds: readonly string[],
): Promise<void> {
  if (addListIds.length > 0) {
    await addCompaniesToLists(companyIds, addListIds);
  }
  if (removeListIds.length > 0) {
    await removeCompaniesFromLists(companyIds, removeListIds);
  }
}

export interface CompanyBulkDeleteResult {
  deleted: number;
  failed: number;
}

/** Deletes each company independently and reports partial failures. */
export async function deleteCompanies(
  ids: readonly string[],
): Promise<CompanyBulkDeleteResult> {
  const settled = await Promise.allSettled(ids.map((id) => deleteCompany(id)));
  const result: CompanyBulkDeleteResult = { deleted: 0, failed: 0 };

  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      // Only rows that actually existed when deleted count; a row that was
      // already gone is neither a deletion nor a failure.
      if (outcome.value) result.deleted += 1;
    } else {
      result.failed += 1;
    }
  }

  return result;
}

/** Deletes a company and, by cascade, its memberships and tags. */
export async function deleteCompany(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("companies")
    .delete()
    .eq("id", id)
    .select("id");

  if (error) throw new Error(`deleteCompany failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/**
 * Applies a tag to a company. Idempotent: tagging twice is a no-op and still
 * returns the tag.
 */
export async function addCompanyTag(
  companyId: string,
  tagId: string,
): Promise<Tag> {
  const [companyResult, tag] = await Promise.all([
    supabaseAdmin()
      .from("companies")
      .select("id")
      .eq("id", companyId)
      .maybeSingle(),
    getTag(tagId),
  ]);

  if (companyResult.error) {
    throw new Error(`addCompanyTag lookup failed: ${companyResult.error.message}`);
  }
  if (companyResult.data === null) throw new DataError("company_not_found");
  if (tag === null) throw new DataError("tag_not_found");

  const { error } = await supabaseAdmin()
    .from("company_tags")
    .upsert(
      { company_id: companyId, tag_id: tagId },
      { onConflict: "company_id,tag_id", ignoreDuplicates: true },
    );

  if (error) throw new Error(`addCompanyTag failed: ${error.message}`);
  return tag;
}

/** Removes a tag from a company. Idempotent: a missing link is not an error. */
export async function removeCompanyTag(
  companyId: string,
  tagId: string,
): Promise<void> {
  const [companyResult, tag] = await Promise.all([
    supabaseAdmin()
      .from("companies")
      .select("id")
      .eq("id", companyId)
      .maybeSingle(),
    getTag(tagId),
  ]);

  if (companyResult.error) {
    throw new Error(
      `removeCompanyTag lookup failed: ${companyResult.error.message}`,
    );
  }
  if (companyResult.data === null) throw new DataError("company_not_found");
  if (tag === null) throw new DataError("tag_not_found");

  const { error } = await supabaseAdmin()
    .from("company_tags")
    .delete()
    .eq("company_id", companyId)
    .eq("tag_id", tagId);

  if (error) throw new Error(`removeCompanyTag failed: ${error.message}`);
}
