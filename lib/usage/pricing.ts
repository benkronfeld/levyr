/**
 * List prices for the paid APIs. Pure and client-safe.
 */

import type { UsageEntry } from "./types";

interface TokenPrice {
  /** USD per 1M tokens. */
  cacheHit: number;
  cacheMiss: number;
  output: number;
}

const DEEPSEEK_FLASH: TokenPrice = {
  cacheHit: 0.003,
  cacheMiss: 0.15,
  output: 0.6,
};

/** Also charged for any unknown model, so costs are never understated. */
const DEEPSEEK_PRO: TokenPrice = {
  cacheHit: 0.022,
  cacheMiss: 0.66,
  output: 1.98,
};

export const DEEPSEEK_PEAK_MULTIPLIER = 2;
export const TAVILY_USD_PER_CREDIT = 0.008;
export const TAVILY_FREE_CREDITS_PER_MONTH = 1000;
export const GENERECT_USD_PER_EMAIL = 0.02;

function count(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) && value > 0 ? value : 0;
}

/** 01:00-04:00 and 06:00-10:00 UTC, Monday to Friday. Holidays are ignored. */
export function isDeepseekPeak(at: Date): boolean {
  const day = at.getUTCDay();
  if (day === 0 || day === 6) return false;
  const hour = at.getUTCHours();
  return (hour >= 1 && hour < 4) || (hour >= 6 && hour < 10);
}

function deepseekPrice(model: string | null | undefined): TokenPrice {
  if (model === "deepseek-flash" || model?.startsWith("deepseek-v4-flash")) {
    return DEEPSEEK_FLASH;
  }
  return DEEPSEEK_PRO;
}

/** The list price of one request sent at `at`, before any free tier. */
export function usageCostUsd(entry: UsageEntry, at: Date): number {
  let cost = 0;

  switch (entry.provider) {
    case "deepseek": {
      const price = deepseekPrice(entry.model);
      const input = count(entry.inputTokens);
      const cached = Math.min(count(entry.cachedInputTokens), input);
      const perMillion =
        cached * price.cacheHit +
        (input - cached) * price.cacheMiss +
        count(entry.outputTokens) * price.output;
      const multiplier = isDeepseekPeak(at) ? DEEPSEEK_PEAK_MULTIPLIER : 1;
      cost = (perMillion / 1_000_000) * multiplier;
      break;
    }
    case "tavily":
      cost = count(entry.credits) * TAVILY_USD_PER_CREDIT;
      break;
    case "generect":
      // A live company lookup costs two of the flat price, told as credits.
      cost =
        entry.outcome === "ok"
          ? GENERECT_USD_PER_EMAIL * (count(entry.credits) || 1)
          : 0;
      break;
    case "hunter":
      cost = 0;
      break;
  }

  // The column is numeric(12, 8).
  return Math.round(cost * 1e8) / 1e8;
}
