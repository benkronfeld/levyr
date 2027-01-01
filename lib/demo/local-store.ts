/**
 * A stand-in for the demo's own database on a developer's machine, so the demo
 * runs locally with no second Supabase project. Counts live in memory and reset
 * with the server. Never used by a production build.
 */

import type { DemoProviderSpend } from "./usage";

export const LOCAL_CREDIT_USD = 1;

export function isLocalDemoStore(): boolean {
  return (
    process.env.NODE_ENV === "development" &&
    !process.env.DEMO_SUPABASE_URL &&
    !process.env.DEMO_SUPABASE_SERVICE_ROLE_KEY
  );
}

const charges = new Map<string, number>();
const searches = new Map<string, number>();
const usage = new Map<string, DemoProviderSpend>();

function spent(): number {
  return [...charges.values()].reduce((sum, amount) => sum + amount, 0);
}

export function localReserve(amountUsd: number) {
  if (spent() + amountUsd > LOCAL_CREDIT_USD) {
    return { status: "exhausted" as const };
  }
  const id = crypto.randomUUID();
  charges.set(id, amountUsd);
  return { status: "ok" as const, charge_id: id };
}

export function localSettle(
  chargeId: string,
  rows: readonly DemoProviderSpend[],
): void {
  charges.set(
    chargeId,
    rows.reduce((sum, row) => sum + row.cost_usd, 0),
  );
  for (const row of rows) {
    const total = usage.get(row.provider);
    usage.set(row.provider, {
      provider: row.provider,
      calls: (total?.calls ?? 0) + row.calls,
      ok_calls: (total?.ok_calls ?? 0) + row.ok_calls,
      input_tokens: (total?.input_tokens ?? 0) + row.input_tokens,
      output_tokens: (total?.output_tokens ?? 0) + row.output_tokens,
      credits: (total?.credits ?? 0) + row.credits,
      basic_searches: (total?.basic_searches ?? 0) + row.basic_searches,
      cost_usd: (total?.cost_usd ?? 0) + row.cost_usd,
    });
  }
}

export function localUsage(): DemoProviderSpend[] {
  return [...usage.values()];
}

export function localTakeSearch(
  visitor: string,
  cap: number,
): "ok" | "exhausted" {
  const used = searches.get(visitor) ?? 0;
  if (used >= cap) return "exhausted";
  searches.set(visitor, used + 1);
  return "ok";
}

export function localSearchesUsed(visitor: string): number {
  return searches.get(visitor) ?? 0;
}

export function localCredit() {
  return {
    limit_usd: LOCAL_CREDIT_USD,
    spent_usd: spent(),
    remaining_usd: Math.max(LOCAL_CREDIT_USD - spent(), 0),
  };
}
