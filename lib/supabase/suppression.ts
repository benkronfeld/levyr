import "server-only";

import {
  buildOrIlikeFilter,
  sanitizeSearchTerm,
} from "@/lib/lists/search";
import { pageRange, totalPages } from "@/lib/pagination";
import {
  normalizeSuppressionDomain,
  normalizeSuppressionEmail,
  type SuppressionQueryInput,
  type SuppressionReason,
} from "@/lib/settings/schema";
import { isUniqueViolation } from "@/lib/supabase/pg-errors";
import { supabaseAdmin } from "@/lib/supabase/admin";

const SUPPRESSION_COLUMNS = "id,email,domain,reason,created_at";
const SUPPRESSION_SEARCH_COLUMNS = ["email", "domain", "reason"] as const;

export interface SuppressionRow {
  id: string;
  email: string | null;
  domain: string | null;
  reason: SuppressionReason;
  created_at: string | null;
}

export interface SuppressionPage {
  entries: SuppressionRow[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface AddSuppressionInput {
  email?: string | null;
  domain?: string | null;
  reason: SuppressionReason;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

/** Escapes LIKE metacharacters so a domain is matched literally. */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (match) => `\\${match}`);
}

/**
 * True when either the email or the domain is on the suppression list.
 * Emails compare through the citext column; domains compare case-insensitively
 * against the stored value.
 */
export async function isSuppressed(
  email: string | null | undefined,
  domain: string | null | undefined,
): Promise<boolean> {
  const checks: PromiseLike<{
    data: unknown;
    error: { message: string } | null;
  }>[] = [];

  if (typeof email === "string" && email.trim() !== "") {
    checks.push(
      supabaseAdmin()
        .from("suppression")
        .select("id")
        .eq("email", email.trim())
        .limit(1)
        .maybeSingle(),
    );
  }

  if (typeof domain === "string" && domain.trim() !== "") {
    const normalized = normalizeSuppressionDomain(domain);
    if (normalized !== "") {
      checks.push(
        supabaseAdmin()
          .from("suppression")
          .select("id")
          .ilike("domain", escapeLikePattern(normalized))
          .limit(1)
          .maybeSingle(),
      );
    }
  }

  const results = await Promise.all(checks);
  for (const result of results) {
    if (result.error) {
      throw repositoryError("isSuppressed", result.error.message);
    }
    if (result.data !== null) return true;
  }

  return false;
}

/**
 * Adds an email or domain to suppression. Returns false when the entry already
 * existed (a duplicate is not an error; the partial unique indexes surface a
 * concurrent insert as 23505).
 */
export async function addSuppression(
  input: AddSuppressionInput,
): Promise<boolean> {
  const row: {
    reason: SuppressionReason;
    email?: string;
    domain?: string;
  } = { reason: input.reason };

  if (typeof input.email === "string" && input.email.trim() !== "") {
    row.email = normalizeSuppressionEmail(input.email);
  }
  if (typeof input.domain === "string" && input.domain.trim() !== "") {
    const domain = normalizeSuppressionDomain(input.domain);
    if (domain !== "") row.domain = domain;
  }

  if (row.email === undefined && row.domain === undefined) {
    throw repositoryError(
      "addSuppression",
      "an email or domain is required",
    );
  }

  const { data, error } = await supabaseAdmin()
    .from("suppression")
    .insert(row)
    .select("id")
    .maybeSingle();

  if (error) {
    if (isUniqueViolation(error)) return false;
    throw repositoryError("addSuppression", error.message);
  }
  return data !== null;
}

/** One page of suppression entries, newest first, with a sanitized search. */
export async function listSuppression(
  query: SuppressionQueryInput,
): Promise<SuppressionPage> {
  const { from, to } = pageRange(query.page, query.page_size);
  const term = sanitizeSearchTerm(query.q ?? "");

  const base = supabaseAdmin()
    .from("suppression")
    .select(SUPPRESSION_COLUMNS, { count: "exact" });

  const filtered =
    term === null
      ? base
      : base.or(buildOrIlikeFilter(SUPPRESSION_SEARCH_COLUMNS, term));

  const { data, error, count } = await filtered
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);

  if (error) throw repositoryError("listSuppression", error.message);

  const total = count ?? 0;
  return {
    entries: (data ?? []) as unknown as SuppressionRow[],
    page: query.page,
    page_size: query.page_size,
    total,
    total_pages: totalPages(total, query.page_size),
  };
}

/** Removes one entry; false when the id does not exist. */
export async function removeSuppression(id: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("suppression")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) throw repositoryError("removeSuppression", error.message);
  return data !== null;
}
