import "server-only";

import { isDemo } from "@/lib/demo/mode";
import { insertApiUsage } from "@/lib/supabase/api-usage";

import { currentUsageFeature } from "./context";
import { demoMeter } from "./demo-meter";
import { usageCostUsd } from "./pricing";
import type { UsageEntry, UsageFeature, UsageRecord } from "./types";

const INSERT_TIMEOUT_MS = 2_000;
/** One demo chat step at peak prices: charged when DeepSeek gives no count. */
const UNCOUNTED_DEMO_CALL_USD = 0.02304;
/** Postgres `integer` maximum. */
const COUNT_MAX = 2_147_483_647;
/** Mirrors the `api_usage_model_valid` check, so an odd id cannot lose a row. */
const MODEL_PATTERN = /^[A-Za-z0-9._:/-]{1,80}$/;

function toCount(value: number | undefined): number {
  if (value === undefined || Number.isNaN(value)) return 0;
  return Math.min(Math.max(Math.round(value), 0), COUNT_MAX);
}

function toRecord(entry: UsageEntry, feature: UsageFeature): UsageRecord {
  const counts = {
    inputTokens: toCount(entry.inputTokens),
    cachedInputTokens: toCount(entry.cachedInputTokens),
    outputTokens: toCount(entry.outputTokens),
    credits: toCount(entry.credits),
  };
  const model = entry.model ?? null;

  return {
    provider: entry.provider,
    feature,
    outcome: entry.outcome,
    model: model !== null && MODEL_PATTERN.test(model) ? model : null,
    ...counts,
    searchDepth: entry.searchDepth ?? null,
    ...(entry.tool === undefined ? {} : { tool: entry.tool }),
    costUsd: usageCostUsd({ ...entry, ...counts }, new Date()),
  };
}

function toDemoRecord(entry: UsageEntry): UsageRecord {
  const record = toRecord(entry, "unattributed");
  const uncounted =
    record.provider === "deepseek" &&
    record.inputTokens === 0 &&
    record.outputTokens === 0 &&
    (entry.outcome === "ok" || entry.interrupted === true);
  return uncounted ? { ...record, costUsd: UNCOUNTED_DEMO_CALL_USD } : record;
}

async function insertWithTimeout(record: UsageRecord): Promise<void> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Races the insert, so a client that ignores the signal cannot hang a caller.
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("usage insert timed out"));
    }, INSERT_TIMEOUT_MS);
  });

  try {
    await Promise.race([
      insertApiUsage(record, { signal: controller.signal }),
      timeout,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** Writes one ledger row for a paid request. Never throws. */
export async function recordUsage(entry: UsageEntry): Promise<void> {
  // The demo has no ledger table; the request's meter charges the visitor.
  if (isDemo()) {
    demoMeter.getStore()?.push(toDemoRecord(entry));
    return;
  }

  // Read before the first await, while the caller's context is certainly live.
  const feature = currentUsageFeature();

  try {
    await insertWithTimeout(toRecord(entry, feature));
  } catch {
    // The error itself is not logged: it could echo request data.
    console.error("Failed to record API usage", {
      provider: entry.provider,
      feature,
    });
  }
}
