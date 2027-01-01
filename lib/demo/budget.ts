import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import {
  isLocalDemoStore,
  localCredit,
  localReserve,
  localSearchesUsed,
  localSettle,
  localTakeSearch,
  localUsage,
} from "./local-store";
import type { DemoProviderSpend } from "./usage";

/**
 * The demo's own store (supabase-demo/schema.sql): hashed visitor ids and
 * spend counters, never text. It is reached with the `DEMO_` variables only. Every
 * failure throws, so a caller that cannot reach it makes no model call.
 */

export class DemoStoreError extends Error {
  constructor(operation: string) {
    super(`demo store: ${operation} failed`);
    this.name = "DemoStoreError";
  }
}

const TIMEOUT_MS = 5_000;
const DEFAULT_GLOBAL_CAP_USD = 20;

let client: SupabaseClient | null = null;

function store(): SupabaseClient {
  if (client !== null) return client;
  const url = process.env.DEMO_SUPABASE_URL;
  const key = process.env.DEMO_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new DemoStoreError("configuration");

  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) =>
        fetch(input, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }),
    },
  });
  return client;
}

/** Spend allowed across every visitor. A bad value stops spending. */
export function globalCapUsd(): number {
  const raw = process.env.DEMO_GLOBAL_CAP_USD?.trim();
  if (raw === undefined || raw === "") return DEFAULT_GLOBAL_CAP_USD;
  const cap = Number(raw);
  return Number.isFinite(cap) && cap > 0 ? cap : 0;
}

/** Runs one store request; `T` is whatever the schema accepts. */
async function ask<T>(
  operation: string,
  schema: z.ZodType<T>,
  request: (
    db: SupabaseClient,
  ) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T> {
  let data: unknown;
  try {
    const result = await request(store());
    if (result.error) throw result.error;
    data = result.data;
  } catch {
    // The cause is dropped: it can echo the URL or a key.
    throw new DemoStoreError(operation);
  }
  const parsed = schema.safeParse(data);
  if (!parsed.success) throw new DemoStoreError(operation);
  return parsed.data;
}

const visitorSchema = z.object({ id: z.string() });

/**
 * The visitor's credit row, created on their first request. It is an `invites`
 * row whose code hash is the visitor's hash, so an existing one keeps what it
 * has spent.
 */
export async function visitorId(hash: string): Promise<string> {
  if (isLocalDemoStore()) return hash;
  await ask("add visitor", z.unknown(), (db) =>
    db.from("invites").upsert(
      { code_hash: hash, expires_at: "2100-01-01T00:00:00Z" },
      { onConflict: "code_hash", ignoreDuplicates: true },
    ),
  );
  const row = await ask("find visitor", visitorSchema, (db) =>
    db.from("invites").select("id").eq("code_hash", hash).single(),
  );
  return row.id;
}

const reservationSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("ok"), charge_id: z.string() }),
  z.object({ status: z.literal("invalid") }),
  z.object({ status: z.literal("exhausted") }),
]);

export type Reservation = z.infer<typeof reservationSchema>;

/** Holds `amountUsd` against the invite and the global cap, atomically. */
export async function reserveBudget(
  inviteId: string,
  amountUsd: number,
): Promise<Reservation> {
  if (isLocalDemoStore()) return localReserve(amountUsd);
  return ask("reserve", reservationSchema, (db) =>
    db.rpc("demo_reserve", {
      p_invite: inviteId,
      p_amount: amountUsd,
      p_global_cap: globalCapUsd(),
    }),
  );
}

/** Replaces a hold with what the request's paid calls cost. */
export async function settleBudget(
  chargeId: string,
  rows: DemoProviderSpend[],
): Promise<void> {
  if (isLocalDemoStore()) return localSettle(chargeId, rows);
  await ask("settle", z.unknown(), (db) =>
    db.rpc("demo_settle_usage", { p_charge: chargeId, p_rows: rows }),
  );
}

/** Counts one web search against the visitor and the shared monthly limit. */
export async function takeSearch(
  inviteId: string,
  visitorCap: number,
  globalCap: number,
): Promise<"ok" | "exhausted"> {
  if (isLocalDemoStore()) return localTakeSearch(inviteId, visitorCap);
  return ask("take search", z.enum(["ok", "exhausted"]), (db) =>
    db.rpc("demo_take_search", {
      p_invite: inviteId,
      p_visitor_cap: visitorCap,
      p_global_cap: globalCap,
    }),
  );
}

const searchesSchema = z.object({ used: z.coerce.number() }).nullable();

/** The visitor's searches counted this UTC month, as `demo_take_search` does. */
export async function readSearchesUsed(inviteId: string): Promise<number> {
  if (isLocalDemoStore()) return localSearchesUsed(inviteId);
  const month = `${new Date().toISOString().slice(0, 7)}-01`;
  const row = await ask("read searches", searchesSchema, (db) =>
    db
      .from("search_usage")
      .select("used")
      .eq("invite_id", inviteId)
      .eq("month", month)
      .maybeSingle(),
  );
  return row?.used ?? 0;
}

const creditSchema = z
  .object({
    limit_usd: z.coerce.number(),
    spent_usd: z.coerce.number(),
    remaining_usd: z.coerce.number(),
  })
  .nullable();

export type Credit = NonNullable<z.infer<typeof creditSchema>>;

const usageSchema = z.array(
  z.object({
    provider: z.enum(["deepseek", "tavily", "wondev"]),
    calls: z.coerce.number(),
    ok_calls: z.coerce.number(),
    input_tokens: z.coerce.number(),
    output_tokens: z.coerce.number(),
    credits: z.coerce.number(),
    basic_searches: z.coerce.number(),
    cost_usd: z.coerce.number(),
  }),
);

/** What this visitor has used of each provider. */
export async function readUsage(
  inviteId: string,
): Promise<DemoProviderSpend[]> {
  if (isLocalDemoStore()) return localUsage();
  return ask("read usage", usageSchema, (db) =>
    db.from("provider_usage").select("*").eq("invite_id", inviteId),
  );
}

/** This invite's credit, or null when the invite is no longer usable. */
export async function readCredit(inviteId: string): Promise<Credit | null> {
  if (isLocalDemoStore()) return localCredit();
  return ask("read credit", creditSchema, (db) =>
    db.rpc("demo_credit", {
      p_invite: inviteId,
      p_global_cap: globalCapUsd(),
    }),
  );
}
