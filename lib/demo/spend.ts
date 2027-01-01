import "server-only";

import { demoMeter } from "@/lib/usage/demo-meter";
import type { UsageRecord } from "@/lib/usage/types";

import { settleBudget } from "./budget";
import type { DemoProviderSpend } from "./usage";

/** One row per provider. Counts and list price only. */
export function summarizeSpend(
  records: readonly UsageRecord[],
): DemoProviderSpend[] {
  const rows = new Map<DemoProviderSpend["provider"], DemoProviderSpend>();
  for (const record of records) {
    const { provider } = record;
    // Retired finders, and the providers the demo never calls (MCP, plan).
    if (
      provider !== "deepseek" &&
      provider !== "tavily" &&
      provider !== "wondev"
    ) {
      continue;
    }
    const row = rows.get(provider) ?? {
      provider,
      calls: 0,
      ok_calls: 0,
      input_tokens: 0,
      output_tokens: 0,
      credits: 0,
      basic_searches: 0,
      cost_usd: 0,
    };
    row.calls += 1;
    if (record.outcome === "ok") row.ok_calls += 1;
    row.input_tokens += record.inputTokens;
    row.output_tokens += record.outputTokens;
    row.credits += record.credits;
    if (record.searchDepth === "basic" && record.outcome !== "error") {
      row.basic_searches += 1;
    }
    row.cost_usd = Math.round((row.cost_usd + record.costUsd) * 1e8) / 1e8;
    rows.set(provider, row);
  }
  return [...rows.values()];
}

/**
 * Runs `run`, then replaces the credit held for it with what its paid requests
 * actually cost, whether or not it succeeded.
 */
export async function trackSpend<T>(
  chargeId: string,
  run: () => Promise<T>,
): Promise<T> {
  const records: UsageRecord[] = [];
  try {
    return await demoMeter.run(records, run);
  } finally {
    try {
      await settleBudget(chargeId, summarizeSpend(records));
    } catch {
      // The request already happened; the hold simply stays.
      console.error("demo spend: settlement failed");
    }
  }
}
