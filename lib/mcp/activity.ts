import "server-only";

import { insertActivity } from "@/lib/supabase/mcp";
import { recordUsage } from "@/lib/usage/record";

import type { AgentOutcome, McpGrant } from "./types";

const INSERT_TIMEOUT_MS = 2_000;
/** Mirrors the `agent_activity_summary_valid` check. */
const SUMMARY_MAX_CHARS = 500;

/**
 * Writes the activity and usage rows for one tool call. Best effort: it never
 * throws and never waits long. Arguments and results are not passed in.
 */
export async function logToolCall(input: {
  grant: McpGrant;
  tool: string;
  outcome: AgentOutcome;
  /** What an action changed; null for reads and refusals. */
  summary: string | null;
}): Promise<void> {
  const { grant, tool, outcome, summary } = input;

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error("timed out")), INSERT_TIMEOUT_MS);
  });

  const activity = async () => {
    try {
      await Promise.race([
        insertActivity({
          grantId: grant.id,
          provider: grant.provider,
          tool,
          outcome,
          summary: summary?.slice(0, SUMMARY_MAX_CHARS) ?? null,
        }),
        timeout,
      ]);
    } catch {
      console.error("Failed to record MCP activity", { tool });
    } finally {
      clearTimeout(timer);
    }
  };

  await Promise.all([
    activity(),
    recordUsage({
      provider: `${grant.provider}_mcp`,
      outcome: outcome === "ok" ? "ok" : "error",
      tool,
    }),
  ]);
}
