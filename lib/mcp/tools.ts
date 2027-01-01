import "server-only";

import { z } from "zod";

import { chatActions, type ActionLog } from "@/lib/chat/actions";
import { stripEmDashes } from "@/lib/chat/punctuation";
import { isBlockedQuestion, REFUSAL } from "@/lib/chat/safety";
import { chatTools } from "@/lib/chat/tools";
import { withUsageFeature } from "@/lib/usage/context";

import { logToolCall } from "./activity";
import { isRateLimited, RATE_LIMITED_MESSAGE } from "./rate-limit";
import { isReplyLocked, lockBeforeReturning, LOCKED_MESSAGE } from "./reply-lock";
import type { AgentOutcome, McpGrant } from "./types";

/**
 * The chatbox's tools, served over MCP. Names, descriptions, schemas and
 * behaviour all come from `lib/chat`; nothing is defined twice.
 */

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: z.ZodType;
  readOnly: boolean;
}

interface ChatTool {
  description?: unknown;
  inputSchema: unknown;
  execute?: (input: never, options: never) => unknown;
}

function define(
  set: Record<string, ChatTool>,
  readOnly: boolean,
): McpToolDefinition[] {
  return Object.entries(set).map(([name, chatTool]) => ({
    name,
    description: String(chatTool.description ?? ""),
    inputSchema: chatTool.inputSchema as z.ZodType,
    readOnly,
  }));
}

export function mcpToolDefinitions(): McpToolDefinition[] {
  return [
    ...define(chatTools(), true),
    ...define(chatActions({ actions: [] }), false),
  ];
}

export interface McpToolResult {
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  isError?: boolean;
}

interface Answer {
  outcome: AgentOutcome;
  body: unknown;
  summary: string | null;
}

const refused = (message: string): Answer => ({
  outcome: "refused",
  body: { error: message },
  summary: null,
});

const failed = (message: string): Answer => ({
  outcome: "error",
  body: { error: message },
  summary: null,
});

function hasBlockedText(value: unknown): boolean {
  if (typeof value === "string") return isBlockedQuestion(value);
  if (typeof value !== "object" || value === null) return false;
  return Object.values(value).some(hasBlockedText);
}

/** The tools report their own failures as `{ error }`, not by throwing. */
function isFailure(body: unknown): boolean {
  if (typeof body !== "object" || body === null) return false;
  if ("error" in body) return true;
  return (
    "results" in body &&
    Array.isArray(body.results) &&
    body.results.some(isFailure)
  );
}

async function execute(chatTool: ChatTool, input: unknown): Promise<unknown> {
  return chatTool.execute!(
    input as never,
    { toolCallId: "mcp", messages: [], context: {} } as never,
  );
}

async function answer(
  grant: McpGrant,
  definition: McpToolDefinition,
  args: unknown,
): Promise<Answer> {
  if (await isRateLimited(grant.provider)) return refused(RATE_LIMITED_MESSAGE);
  if (hasBlockedText(args)) return refused(REFUSAL);

  const parsed = await definition.inputSchema.safeParseAsync(args);
  if (!parsed.success) {
    return failed(`Invalid arguments: ${z.prettifyError(parsed.error)}`);
  }

  const { name, readOnly } = definition;
  if (readOnly) {
    const set: Record<string, ChatTool> = chatTools();
    let body = await execute(set[name], parsed.data);
    // Both carry text other people wrote, so both stop changes for a while.
    if (
      name === "list_replies" ||
      (name === "research_contact" && !isFailure(body))
    ) {
      body = await lockBeforeReturning(grant, body);
    }
    return { outcome: isFailure(body) ? "error" : "ok", body, summary: null };
  }

  if (await isReplyLocked(grant)) return refused(LOCKED_MESSAGE);
  const log: ActionLog = { actions: [] };
  const set: Record<string, ChatTool> = chatActions(log);
  const body = await execute(set[name], parsed.data);
  const changed = log.actions.length > 0;
  return {
    // A partly successful call did change something.
    outcome: !changed && isFailure(body) ? "error" : "ok",
    body,
    summary: changed ? stripEmDashes(log.actions.join("; ")) : null,
  };
}

/** One tool call: checked, run, logged. Never throws. */
export async function callMcpTool(
  grant: McpGrant,
  definition: McpToolDefinition,
  args: unknown,
): Promise<McpToolResult> {
  return withUsageFeature("mcp", async () => {
    let result: Answer;
    try {
      result = await answer(grant, definition, args);
    } catch (error) {
      console.error(
        `MCP tool ${definition.name} failed:`,
        error instanceof Error ? error.name : "unknown error",
      );
      result = failed("That could not be done right now.");
    }

    await logToolCall({
      grant,
      tool: definition.name,
      outcome: result.outcome,
      summary: result.summary,
    });

    return {
      content: [{ type: "text", text: JSON.stringify(result.body) }],
      ...(result.outcome === "ok" ? {} : { isError: true }),
    };
  });
}
