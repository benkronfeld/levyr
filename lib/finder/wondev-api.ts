import "server-only";

import { stopIfCancelled } from "@/lib/progress/limit";
import { env } from "@/lib/env";
import { ProviderError, requestJson } from "@/lib/providers/http";
import { recordUsage } from "@/lib/usage/record";

/*
 * One POST to won.dev's enrichment API. Each call is written to the usage
 * ledger with the price won.dev says it charged; finding nothing is free.
 */

const BASE_URL = "https://api.won.dev/v1";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function errorCode(body: unknown): string | null {
  if (!isRecord(body) || !isRecord(body.error)) return null;
  const code = body.error.code;
  return typeof code === "string" ? code.slice(0, 100) : null;
}

function charged(body: unknown): number {
  if (!isRecord(body) || !isRecord(body.usage)) return 0;
  // A stored answer given again is free.
  if (body.usage.replayed === true) return 0;
  const cost = body.usage.cost;
  return typeof cost === "number" && Number.isFinite(cost) && cost > 0
    ? cost
    : 0;
}

export async function wondevRequest(input: {
  path: string;
  body: Record<string, unknown>;
  timeoutMs: number;
  /** Whether the answer holds what was asked for, for the ledger. */
  found: (response: unknown) => boolean;
}): Promise<unknown> {
  stopIfCancelled();
  // Read before the request: a missing key sends nothing and records nothing.
  const key = env.wondevApiKey();
  if (key === null) {
    throw new ProviderError("wondev", "auth", "won.dev is not configured");
  }

  let response: unknown;
  try {
    response = await requestJson<unknown>({
      provider: "wondev",
      url: `${BASE_URL}${input.path}`,
      method: "POST",
      headers: { authorization: `Bearer ${key}` },
      body: input.body,
      timeoutMs: input.timeoutMs,
      errorDetail: errorCode,
    });
  } catch (error) {
    const missing =
      error instanceof ProviderError && error.kind === "no_result";
    await recordUsage({
      provider: "wondev",
      outcome: missing ? "not_found" : "error",
    });
    throw error;
  }

  await recordUsage({
    provider: "wondev",
    outcome: input.found(response) ? "ok" : "not_found",
    costUsd: charged(response),
  });
  return response;
}
