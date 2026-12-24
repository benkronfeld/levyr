import "server-only";

import type { FinderStatus } from "@/lib/finder/types";

import { supabaseAdmin } from "./admin";
import { isUniqueViolation } from "./pg-errors";

const FOUND_EMAIL_COLUMNS =
  "id, full_name, domain, email, hunter_status, provider, looked_up_at";

export interface FoundEmailRow {
  id: string;
  full_name: string;
  domain: string;
  email: string | null;
  hunter_status: FinderStatus | null;
  provider: string;
  looked_up_at: string;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

function asRow(value: unknown): FoundEmailRow | null {
  return (value as unknown as FoundEmailRow | null) ?? null;
}

/**
 * Case-insensitive exact lookup on the cache's unique key
 * (`lower(full_name), lower(domain), provider`).
 */
export async function findFoundEmail(
  fullName: string,
  domain: string,
  provider: string,
): Promise<FoundEmailRow | null> {
  const { data, error } = await supabaseAdmin()
    .from("found_emails")
    .select(FOUND_EMAIL_COLUMNS)
    .ilike("full_name", escapeLike(fullName))
    .ilike("domain", escapeLike(domain))
    .eq("provider", provider)
    .maybeSingle();

  if (error) throw new Error(`findFoundEmail failed: ${error.message}`);
  return asRow(data);
}

/**
 * Stores a provider result. The unique index is expression-based, so a plain
 * upsert cannot target it; a concurrent insert is resolved by re-reading the
 * winner instead.
 */
export async function insertFoundEmail(input: {
  full_name: string;
  domain: string;
  email: string | null;
  hunter_status: FinderStatus;
  provider: string;
}): Promise<FoundEmailRow> {
  const { provider } = input;
  const { data, error } = await supabaseAdmin()
    .from("found_emails")
    .insert({
      full_name: input.full_name,
      domain: input.domain,
      email: input.email,
      hunter_status: input.hunter_status,
      provider,
    })
    .select(FOUND_EMAIL_COLUMNS)
    .single();

  if (error) {
    if (isUniqueViolation(error)) {
      const existing = await findFoundEmail(
        input.full_name,
        input.domain,
        provider,
      );
      if (existing !== null) return existing;
    }
    throw new Error(`insertFoundEmail failed: ${error.message}`);
  }

  const row = asRow(data);
  if (row === null) throw new Error("insertFoundEmail returned no row");
  return row;
}
