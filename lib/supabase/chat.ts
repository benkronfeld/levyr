import "server-only";

import { displayCompanySize } from "@/lib/companies/size-bands";
import {
  deriveSendingStatus,
  pickLatestEnrollment,
  type EnrollmentStatus,
} from "@/lib/leads/status";
import type { LeadPriority, SendingStatus } from "@/lib/leads/types";
import { buildOrIlikeFilter, sanitizeSearchTerm } from "@/lib/lists/search";
import type { ListType } from "@/lib/lists/types";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { selectInBatches } from "@/lib/supabase/batch";
import { listLists } from "@/lib/supabase/lists";
import { listTags } from "@/lib/supabase/tags";

/**
 * Reads behind the chatbox tools: searches across every list, which the page
 * loaders cannot do. Selects only; a test keeps it that way.
 */

/** Most rows any chatbox search returns; `total` carries the real count. */
export const CHAT_ROW_LIMIT = 50;

export interface ContactFilters {
  /** Page of `CHAT_ROW_LIMIT` rows, from 1. */
  page?: number;
  name?: string;
  company?: string;
  jobTitle?: string;
  location?: string;
  list?: string;
}

export interface CompanyFilters {
  name?: string;
  location?: string;
  tag?: string;
  list?: string;
}

export interface ChatContact {
  id: string;
  full_name: string;
  email: string | null;
  linkedin_url: string | null;
  company: string | null;
  job_title: string | null;
  location: string | null;
  priority: LeadPriority | null;
  bio: string | null;
  created_at: string;
  lists: string[];
  sending_status: SendingStatus;
}

export interface ChatCompany {
  id: string;
  name: string;
  website: string | null;
  location: string | null;
  size: string | null;
  bio: string | null;
  created_at: string;
  lists: string[];
  tags: string[];
}

export interface SearchResult<T> {
  total: number;
  rows: T[];
  /** Why nothing could match, e.g. an unknown list name. */
  note?: string;
}

const CONTACT_COLUMNS =
  "id,full_name,email,linkedin_url,company,job_title,location,priority,bio,created_at";
const COMPANY_COLUMNS = "id,name,website,location,size,bio,created_at";

type ContactBase = Omit<ChatContact, "lists" | "sending_status">;
type CompanyBase = Omit<ChatCompany, "lists" | "tags">;

function failure(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

/** `[column, filter]` per non-blank term; each becomes its own ANDed clause. */
function textClauses(
  terms: readonly (readonly [string, string | undefined])[],
): string[] {
  return terms.flatMap(([column, value]) => {
    const term = sanitizeSearchTerm(value ?? "");
    return term === null ? [] : [buildOrIlikeFilter([column], term)];
  });
}

/** Names matching `wanted`, ignoring case: exact ones, else those containing it. */
function matchByName<T extends { name: string }>(
  items: readonly T[],
  wanted: string,
): T[] {
  const needle = wanted.toLowerCase();
  const exact = items.filter((item) => item.name.toLowerCase() === needle);
  if (exact.length > 0) return exact;
  return items.filter((item) => item.name.toLowerCase().includes(needle));
}

/** The note for a list or tag name that matched nothing. */
function unknownName(
  kind: string,
  wanted: string,
  items: readonly { name: string }[],
): SearchResult<never> {
  const names = items.slice(0, CHAT_ROW_LIMIT).map((item) => item.name);
  return {
    total: 0,
    rows: [],
    note: `No ${kind} is named like "${wanted}". Existing: ${names.join(", ") || "none"}.`,
  };
}

function group<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const current = groups.get(key(row));
    if (current === undefined) groups.set(key(row), [row]);
    else current.push(row);
  }
  return groups;
}

async function listNamesById(type: ListType): Promise<Map<string, string>> {
  const lists = await listLists(type);
  return new Map(lists.map((list) => [list.id, list.name]));
}

export async function searchChatContacts(
  filters: ContactFilters,
): Promise<SearchResult<ChatContact>> {
  let listIds: string[] | null = null;
  const wantedList = sanitizeSearchTerm(filters.list ?? "");
  if (wantedList !== null) {
    const lists = await listLists("leads");
    const matched = matchByName(lists, wantedList);
    if (matched.length === 0) return unknownName("list", wantedList, lists);
    listIds = matched.map((list) => list.id);
  }

  let query = supabaseAdmin()
    .from("leads")
    .select(
      listIds === null
        ? CONTACT_COLUMNS
        : `${CONTACT_COLUMNS},lead_list_members!inner(list_id)`,
      { count: "exact" },
    );
  if (listIds !== null) {
    query = query.in("lead_list_members.list_id", listIds);
  }
  for (const clause of textClauses([
    ["full_name", filters.name],
    ["company", filters.company],
    ["job_title", filters.jobTitle],
    ["location", filters.location],
  ])) {
    query = query.or(clause);
  }

  const from = ((filters.page ?? 1) - 1) * CHAT_ROW_LIMIT;
  const { data, error, count } = await query
    .order("full_name", { ascending: true })
    .order("id", { ascending: true })
    .range(from, from + CHAT_ROW_LIMIT - 1);
  if (error) throw failure("searchChatContacts", error.message);

  const found = (data ?? []) as unknown as ContactBase[];
  const ids = found.map((row) => row.id);

  const [memberships, enrollments, listNames] = await Promise.all([
    selectInBatches<{ lead_id: string; list_id: string }>(
      ids,
      "searchChatContacts memberships",
      (batch, from, to) =>
        supabaseAdmin()
          .from("lead_list_members")
          .select("lead_id,list_id")
          .in("lead_id", batch)
          .order("lead_id")
          .order("list_id")
          .range(from, to),
    ),
    selectInBatches<{
      id: string;
      lead_id: string;
      status: EnrollmentStatus;
      created_at: string;
    }>(ids, "searchChatContacts enrollments", (batch, from, to) =>
      supabaseAdmin()
        .from("enrollments")
        .select("id,lead_id,status,created_at")
        .in("lead_id", batch)
        .order("id")
        .range(from, to),
    ),
    ids.length === 0 ? new Map<string, string>() : listNamesById("leads"),
  ]);

  const membershipsByLead = group(memberships, (row) => row.lead_id);
  const enrollmentsByLead = group(enrollments, (row) => row.lead_id);

  return {
    total: count ?? found.length,
    rows: found.map((row) => ({
      id: row.id,
      full_name: row.full_name,
      email: row.email,
      linkedin_url: row.linkedin_url,
      company: row.company,
      job_title: row.job_title,
      location: row.location,
      priority: row.priority,
      bio: row.bio,
      created_at: row.created_at,
      lists: (membershipsByLead.get(row.id) ?? []).flatMap(
        (member) => listNames.get(member.list_id) ?? [],
      ),
      sending_status: deriveSendingStatus(
        pickLatestEnrollment(enrollmentsByLead.get(row.id) ?? []),
      ),
    })),
  };
}

export async function searchChatCompanies(
  filters: CompanyFilters,
): Promise<SearchResult<ChatCompany>> {
  let listIds: string[] | null = null;
  const wantedList = sanitizeSearchTerm(filters.list ?? "");
  if (wantedList !== null) {
    const lists = await listLists("companies");
    const matched = matchByName(lists, wantedList);
    if (matched.length === 0) return unknownName("list", wantedList, lists);
    listIds = matched.map((list) => list.id);
  }

  const tags = await listTags();
  let tagIds: string[] | null = null;
  const wantedTag = sanitizeSearchTerm(filters.tag ?? "");
  if (wantedTag !== null) {
    const matched = matchByName(tags, wantedTag);
    if (matched.length === 0) return unknownName("tag", wantedTag, tags);
    tagIds = matched.map((tag) => tag.id);
  }

  const columns = [
    COMPANY_COLUMNS,
    // Unlisted rows only feed company cards; they are not the owner's list.
    "company_list_members!inner(list_id)",
    ...(tagIds === null ? [] : ["company_tags!inner(tag_id)"]),
  ].join(",");

  let query = supabaseAdmin()
    .from("companies")
    .select(columns, { count: "exact" });
  if (listIds !== null) {
    query = query.in("company_list_members.list_id", listIds);
  }
  if (tagIds !== null) query = query.in("company_tags.tag_id", tagIds);
  for (const clause of textClauses([
    ["name", filters.name],
    ["location", filters.location],
  ])) {
    query = query.or(clause);
  }

  const { data, error, count } = await query
    .order("name", { ascending: true })
    .order("id", { ascending: true })
    .range(0, CHAT_ROW_LIMIT - 1);
  if (error) throw failure("searchChatCompanies", error.message);

  const found = (data ?? []) as unknown as CompanyBase[];
  const ids = found.map((row) => row.id);

  const [memberships, tagged, listNames] = await Promise.all([
    selectInBatches<{ company_id: string; list_id: string }>(
      ids,
      "searchChatCompanies memberships",
      (batch, from, to) =>
        supabaseAdmin()
          .from("company_list_members")
          .select("company_id,list_id")
          .in("company_id", batch)
          .order("company_id")
          .order("list_id")
          .range(from, to),
    ),
    selectInBatches<{ company_id: string; tag_id: string }>(
      ids,
      "searchChatCompanies tags",
      (batch, from, to) =>
        supabaseAdmin()
          .from("company_tags")
          .select("company_id,tag_id")
          .in("company_id", batch)
          .order("company_id")
          .order("tag_id")
          .range(from, to),
    ),
    ids.length === 0 ? new Map<string, string>() : listNamesById("companies"),
  ]);

  const membershipsByCompany = group(memberships, (row) => row.company_id);
  const tagsByCompany = group(tagged, (row) => row.company_id);
  const tagNames = new Map(tags.map((tag) => [tag.id, tag.name]));

  return {
    total: count ?? found.length,
    rows: found.map((row) => ({
      id: row.id,
      name: row.name,
      website: row.website,
      location: row.location,
      size: displayCompanySize(row.size),
      bio: row.bio,
      created_at: row.created_at,
      lists: (membershipsByCompany.get(row.id) ?? []).flatMap(
        (member) => listNames.get(member.list_id) ?? [],
      ),
      tags: (tagsByCompany.get(row.id) ?? []).flatMap(
        (entry) => tagNames.get(entry.tag_id) ?? [],
      ),
    })),
  };
}

/** The stored snippet of each reply event, keyed by `events.id`. */
export async function readReplySnippets(
  eventIds: readonly string[],
): Promise<Map<string, string>> {
  const rows = await selectInBatches<{ id: string; snippet: string | null }>(
    eventIds,
    "readReplySnippets",
    (batch, from, to) =>
      supabaseAdmin()
        .from("events")
        .select("id,snippet")
        .in("id", batch)
        .order("id")
        .range(from, to),
  );
  return new Map(
    rows.flatMap((row) =>
      row.snippet === null ? [] : [[row.id, row.snippet] as const],
    ),
  );
}
