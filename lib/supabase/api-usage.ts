import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import { TAVILY_FREE_CREDITS_PER_MONTH } from "@/lib/usage/pricing";
import type {
  UsageBucket,
  UsageFeature,
  UsageProvider,
  UsageRecord,
  UsageSummaryRow,
} from "@/lib/usage/types";

/** One `api_usage_summary` row. PostgREST may send numerics as strings. */
interface SummaryDbRow {
  bucket: string;
  provider: UsageProvider;
  feature: UsageFeature;
  calls: number | string;
  ok_calls: number | string;
  not_found_calls: number | string;
  error_calls: number | string;
  input_tokens: number | string;
  cached_input_tokens: number | string;
  output_tokens: number | string;
  credits: number | string;
  basic_searches: number | string;
  advanced_searches: number | string;
  cost_usd: number | string;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

export async function insertApiUsage(
  record: UsageRecord,
  options: { signal?: AbortSignal } = {},
): Promise<void> {
  const query = supabaseAdmin().from("api_usage").insert({
    provider: record.provider,
    feature: record.feature,
    outcome: record.outcome,
    model: record.model,
    input_tokens: record.inputTokens,
    cached_input_tokens: record.cachedInputTokens,
    output_tokens: record.outputTokens,
    credits: record.credits,
    search_depth: record.searchDepth,
    cost_usd: record.costUsd,
    ...(record.tool === undefined ? {} : { tool: record.tool }),
  });
  const { error } = await (options.signal
    ? query.abortSignal(options.signal)
    : query);

  if (error) throw repositoryError("insertApiUsage", error.message);
}

/** Grouped usage from the `from` date (`YYYY-MM-DD`) in `timezone`. */
export async function getUsageSummary(input: {
  bucket: UsageBucket;
  from: string;
  timezone: string;
}): Promise<UsageSummaryRow[]> {
  const { data, error } = await supabaseAdmin().rpc("api_usage_summary", {
    p_bucket: input.bucket,
    p_from: input.from,
    p_timezone: input.timezone,
    p_tavily_free_credits: TAVILY_FREE_CREDITS_PER_MONTH,
  });

  if (error) throw repositoryError("getUsageSummary", error.message);

  return ((data ?? []) as SummaryDbRow[]).map((row) => ({
    bucket: row.bucket,
    provider: row.provider,
    feature: row.feature,
    calls: Number(row.calls),
    okCalls: Number(row.ok_calls),
    notFoundCalls: Number(row.not_found_calls),
    errorCalls: Number(row.error_calls),
    inputTokens: Number(row.input_tokens),
    cachedInputTokens: Number(row.cached_input_tokens),
    outputTokens: Number(row.output_tokens),
    credits: Number(row.credits),
    basicSearches: Number(row.basic_searches),
    advancedSearches: Number(row.advanced_searches),
    costUsd: Number(row.cost_usd),
  }));
}
