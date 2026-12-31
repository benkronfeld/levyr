import "server-only";

import { countActivitySince } from "@/lib/supabase/mcp";

import type { McpProvider } from "./types";

/**
 * Tool calls a provider may make in one window, counted from `agent_activity`
 * so it holds across serverless instances. Calls made at the same moment can
 * pass it by a few.
 */
export const RATE_LIMIT_CALLS = 60;
export const RATE_LIMIT_WINDOW_MS = 60_000;

export const RATE_LIMITED_MESSAGE = `Too many requests: at most ${RATE_LIMIT_CALLS} tool calls a minute. Wait a moment and try again.`;

export async function isRateLimited(
  provider: McpProvider,
  now: Date = new Date(),
): Promise<boolean> {
  const since = new Date(now.getTime() - RATE_LIMIT_WINDOW_MS);
  return (await countActivitySince(provider, since)) >= RATE_LIMIT_CALLS;
}
