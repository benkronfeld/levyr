import "server-only";

import type { AppError, ErrorScope } from "@/lib/health/types";
import { supabaseAdmin } from "@/lib/supabase/admin";

interface Row {
  id: string;
  dedupe_key: string;
  scope: ErrorScope;
  code: string;
  message: string;
  context: Record<string, string | number> | null;
  occurrences: number;
  first_seen_at: string;
  last_seen_at: string;
  resolved_at: string | null;
  acknowledged_at: string | null;
  alerted_at: string | null;
}

const toError = (row: Row): AppError => ({
  id: row.id,
  dedupeKey: row.dedupe_key,
  scope: row.scope,
  code: row.code,
  message: row.message,
  context: row.context ?? {},
  occurrences: row.occurrences,
  firstSeenAt: row.first_seen_at,
  lastSeenAt: row.last_seen_at,
  resolvedAt: row.resolved_at,
  acknowledgedAt: row.acknowledged_at,
  alertedAt: row.alerted_at,
});

export async function upsertAppError(input: {
  dedupeKey: string;
  scope: ErrorScope;
  code: string;
  message: string;
  context: Record<string, string | number>;
}): Promise<void> {
  const { error } = await supabaseAdmin().rpc("record_app_error", {
    p_dedupe_key: input.dedupeKey,
    p_scope: input.scope,
    p_code: input.code,
    p_message: input.message,
    p_context: input.context,
  });
  if (error) throw new Error(`upsertAppError failed: ${error.message}`);
}

export async function listUnresolvedErrors(limit = 100): Promise<AppError[]> {
  const { data, error } = await supabaseAdmin()
    .from("app_errors")
    .select("*")
    .is("resolved_at", null)
    .order("last_seen_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`listUnresolvedErrors failed: ${error.message}`);
  return ((data ?? []) as Row[]).map(toError);
}

async function stamp(
  operation: string,
  column: "resolved_at" | "acknowledged_at" | "alerted_at",
  match: "id" | "dedupe_key",
  values: readonly string[],
): Promise<number> {
  if (values.length === 0) return 0;
  const { data, error } = await supabaseAdmin()
    .from("app_errors")
    .update({ [column]: new Date().toISOString() })
    .in(match, [...values])
    .select("id");
  if (error) throw new Error(`${operation} failed: ${error.message}`);
  return data?.length ?? 0;
}

/** False when there is no such error. */
export async function resolveAppError(id: string): Promise<boolean> {
  return (await stamp("resolveAppError", "resolved_at", "id", [id])) > 0;
}

/** False when there is no such error. */
export async function acknowledgeAppError(id: string): Promise<boolean> {
  return (await stamp("acknowledgeAppError", "acknowledged_at", "id", [id])) > 0;
}

export async function resolveAppErrorsByKey(
  keys: readonly string[],
): Promise<void> {
  await stamp("resolveAppErrorsByKey", "resolved_at", "dedupe_key", keys);
}

export async function markAlerted(keys: readonly string[]): Promise<void> {
  await stamp("markAlerted", "alerted_at", "dedupe_key", keys);
}
