import "server-only";

import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

import { globalCapUsd } from "./budget";
import { isLocalDemoStore, localCredit } from "./local-store";

/**
 * What the demo's health response says about its store (M21). Read only, with
 * the grants supabase-demo/schema.sql already gives, so it needs no new SQL.
 */

export interface DemoStoreHealth {
  store: boolean;
  spendBelowCap: boolean;
}

const TIMEOUT_MS = 4_000;
/** PostgREST returns at most this many rows per request by default. */
const PAGE_SIZE = 1_000;
const MAX_PAGES = 20;

const rowsSchema = z.array(z.object({ spent_usd: z.coerce.number() }));

/** Spend across every visitor, summed as `demo_reserve` sums it. */
async function globalSpendUsd(): Promise<number> {
  const url = process.env.DEMO_SUPABASE_URL;
  const key = process.env.DEMO_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("demo store is not configured");
  // One deadline for every page, under the probe's own timeout.
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const db = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) => fetch(input, { ...init, signal }),
    },
  });

  let total = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const { data, error } = await db
      .from("invites")
      .select("spent_usd")
      .gt("spent_usd", 0)
      .order("id")
      .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
    if (error) throw new Error("demo store read failed");
    const rows = rowsSchema.parse(data);
    total += rows.reduce((sum, row) => sum + row.spent_usd, 0);
    if (rows.length < PAGE_SIZE) return total;
  }
  // A partial sum could pass when the true one is over the cap.
  throw new Error("demo store has too many rows to sum");
}

/** Never throws; a store that cannot be read reports both as false. */
export async function readDemoStoreHealth(): Promise<DemoStoreHealth> {
  if (isLocalDemoStore()) {
    return { store: true, spendBelowCap: localCredit().remaining_usd > 0 };
  }
  try {
    const spent = await globalSpendUsd();
    return { store: true, spendBelowCap: spent < globalCapUsd() };
  } catch {
    // The cause is dropped: it can echo the URL or a key.
    console.error("demo health: the store could not be read");
    return { store: false, spendBelowCap: false };
  }
}
