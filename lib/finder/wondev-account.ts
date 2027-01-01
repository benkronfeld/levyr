import "server-only";

import { env } from "@/lib/env";
import { ProviderError, requestJson } from "@/lib/providers/http";

/*
 * What won.dev says was spent and is left to spend (M19). Free, read-only
 * calls, so nothing is recorded as usage.
 */

const ACCOUNT_URL = "https://api.won.dev/v1/account";
const TIMEOUT_MS = 5_000;
const CACHE_MS = 60_000;

/** By figure and the number of days asked for. */
const cache = new Map<string, { usd: number; expiresAt: number }>();

function isAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * The smaller of the account balance and this key's remaining budget, when it
 * has one. Null when the response has another shape.
 */
function parseLeft(payload: unknown): number | null {
  const data = (
    payload as {
      data?: { balance?: unknown; key?: { remaining?: unknown } | null };
    } | null
  )?.data;
  const balance = data?.balance;
  const remaining = data?.key?.remaining;
  if (!isAmount(balance)) return null;
  if (remaining !== null && !isAmount(remaining)) return null;
  // An overdrawn account has nothing left, not less than nothing.
  return Math.max(0, remaining === null ? balance : Math.min(balance, remaining));
}

/** Spent in the period asked for. Null when the response has another shape. */
function parseSpent(payload: unknown): number | null {
  const spent = (payload as { data?: { spent?: unknown } } | null)?.data?.spent;
  return isAmount(spent) && spent >= 0 ? spent : null;
}

/** Null without a key or when won.dev cannot be read. */
async function readAccount(
  days: number,
  parse: (payload: unknown) => number | null,
): Promise<number | null> {
  const key = env.wondevApiKey();
  if (key === null) return null;

  try {
    const payload = await requestJson<unknown>({
      provider: "wondev",
      url: `${ACCOUNT_URL}?days=${days}`,
      headers: { authorization: `Bearer ${key}` },
      timeoutMs: TIMEOUT_MS,
    });
    return parse(payload);
  } catch (error) {
    console.error(
      "won.dev account read failed:",
      error instanceof ProviderError ? error.kind : "unknown_error",
    );
    return null;
  }
}

async function cached(
  figure: "left" | "spent",
  days: number,
  parse: (payload: unknown) => number | null,
): Promise<number | null> {
  const id = `${figure}:${days}`;
  const held = cache.get(id);
  if (held !== undefined && Date.now() < held.expiresAt) return held.usd;
  const usd = await readAccount(days, parse);
  if (usd !== null) cache.set(id, { usd, expiresAt: Date.now() + CACHE_MS });
  return usd;
}

/** In USD; null without a key or when won.dev cannot be read. */
export function getWondevLeftUsd(): Promise<number | null> {
  return cached("left", 1, parseLeft);
}

/**
 * Everything charged to the key in the last `days` 24-hour periods, in USD,
 * whoever asked: the app, the demo on the same key, or anything else.
 */
export function getWondevSpentUsd(days: number): Promise<number | null> {
  return cached("spent", days, parseSpent);
}
