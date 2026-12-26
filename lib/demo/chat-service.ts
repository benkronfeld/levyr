import "server-only";

import type { ToolSet } from "ai";

import { generateWithTools, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { demoChatInstructions } from "@/lib/chat/prompts";
import { stripEmDashes } from "@/lib/chat/punctuation";
import {
  CHAT_MAX_ANSWER_CHARS,
  type ChatResponse,
  type ChatTurn,
} from "@/lib/chat/schema";
import { splitSuggestions } from "@/lib/chat/suggestions";
import { chatTools } from "@/lib/chat/tools";
import { isBlockedQuestion, REFUSAL } from "@/lib/chat/safety";
import { usageCostUsd } from "@/lib/usage/pricing";

import { reserveBudget, settleBudget, type TokenCounts } from "./budget";
import { snapshotSource, type ChatSnapshot } from "./chat-source";

/**
 * One demo question, paid from a visitor's credit. The most it can cost is held
 * first and replaced by the real cost afterwards. Nothing here is stored or
 * logged except amounts and token counts.
 */

/** The only model the ceiling below is priced for. */
export const DEMO_MODEL = "deepseek-flash";

export const MAX_STEPS = 4;
export const MAX_OUTPUT_TOKENS = 1_200;
/** Instructions plus messages of one step; a larger step is never sent. */
export const MAX_INPUT_BYTES = 60_000;
/** Allowance for the tool definitions; a test holds them under it. */
export const TOOL_DEFINITION_BYTES = 8_000;
/** All tool results of one question together. */
export const TOOL_RESULT_BYTES = 24_000;
/** Earlier turns beyond this are dropped. */
export const HISTORY_BYTES = 8_000;

/** A Monday inside DeepSeek's peak hours, when prices double. */
const PEAK = new Date("2026-01-05T02:00:00Z");

/*
 * A token is at least one byte, so a step's input tokens are at most
 * 60,000 + 8,000 = 68,000. At the peak price of an uncached token:
 *   input  68,000 x $0.30/M = $0.02040
 *   output  1,200 x $1.20/M = $0.00144
 *   one step                 = $0.02184
 *   4 steps                  = $0.08736 held per question.
 */
export const RESERVE_USD =
  MAX_STEPS *
  usageCostUsd(
    {
      provider: "deepseek",
      outcome: "ok",
      model: DEMO_MODEL,
      inputTokens: MAX_INPUT_BYTES + TOOL_DEFINITION_BYTES,
      outputTokens: MAX_OUTPUT_TOKENS,
    },
    PEAK,
  );

export class DemoChatError extends Error {
  constructor(
    readonly code:
      | "chat_unavailable"
      | "demo_credit_exhausted"
      | "demo_access_blocked",
  ) {
    super(code);
    this.name = "DemoChatError";
  }
}

/** The read tools only: no changes and no web search. */
export function demoTools(snapshot: ChatSnapshot, now?: Date): ToolSet {
  const all = chatTools(snapshotSource(snapshot, now));
  const tools: ToolSet = {
    search_contacts: all.search_contacts,
    search_companies: all.search_companies,
    list_lists: all.list_lists,
    get_queue: all.get_queue,
    list_sequences: all.list_sequences,
    list_replies: all.list_replies,
    get_stats: all.get_stats,
  };

  let used = 0;
  return Object.fromEntries(
    Object.entries(tools).map(([name, definition]) => {
      const execute = definition.execute!;
      return [
        name,
        {
          ...definition,
          execute: async (...args: Parameters<typeof execute>) => {
            const result: unknown = await execute(...args);
            const size = Buffer.byteLength(JSON.stringify(result) ?? "");
            if (used + size > TOOL_RESULT_BYTES) {
              return { error: "Too much data. Narrow the search." };
            }
            used += size;
            return result;
          },
        },
      ];
    }),
  ) as ToolSet;
}

/** The newest turns that fit, always including the question. */
export function trimTurns(turns: readonly ChatTurn[]): ChatTurn[] {
  let start = turns.length - 1;
  let bytes = Buffer.byteLength(turns[start].content);
  while (start > 0) {
    bytes += Buffer.byteLength(turns[start - 1].content);
    if (bytes > HISTORY_BYTES) break;
    start -= 1;
  }
  return turns.slice(start);
}

export async function answerDemoChat(input: {
  inviteId: string;
  messages: ChatTurn[];
  snapshot: ChatSnapshot;
  signal?: AbortSignal;
}): Promise<ChatResponse> {
  if (!isDeepseekConfigured() || process.env.DEEPSEEK_MODEL !== DEMO_MODEL) {
    throw new DemoChatError("chat_unavailable");
  }

  // Refused before any credit is held.
  if (isBlockedQuestion(input.messages.at(-1)?.content ?? "")) {
    return { answer: REFUSAL, actions: [] };
  }

  // Throws when the store is unreachable, so no model call follows.
  const reservation = await reserveBudget(input.inviteId, RESERVE_USD);
  if (reservation.status === "invalid") {
    throw new DemoChatError("demo_access_blocked");
  }
  if (reservation.status === "exhausted") {
    throw new DemoChatError("demo_credit_exhausted");
  }

  const tokens: TokenCounts = {
    inputTokens: 0,
    cachedInputTokens: 0,
    outputTokens: 0,
  };
  let cost = 0;
  let unknownCost = false;

  // A failed call throws past the settlement, so its hold stays.
  const answer = await generateWithTools({
    instructions: demoChatInstructions({
      now: new Date(),
      timeZone: input.snapshot.timeZone,
    }),
    messages: trimTurns(input.messages),
    tools: demoTools(input.snapshot),
    maxSteps: MAX_STEPS,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    maxInputBytes: MAX_INPUT_BYTES,
    disableThinking: true,
    signal: input.signal,
    onUsage: (usage) => {
      if (usage.inputTokens === undefined || usage.outputTokens === undefined) {
        unknownCost = true;
        return;
      }
      const step = {
        inputTokens: usage.inputTokens,
        cachedInputTokens: usage.inputTokenDetails?.cacheReadTokens ?? 0,
        outputTokens: usage.outputTokens,
      };
      tokens.inputTokens += step.inputTokens;
      tokens.cachedInputTokens += step.cachedInputTokens;
      tokens.outputTokens += step.outputTokens;
      cost += usageCostUsd(
        { provider: "deepseek", outcome: "ok", model: DEMO_MODEL, ...step },
        new Date(),
      );
    },
  });

  if (!unknownCost) {
    try {
      await settleBudget(reservation.charge_id, cost, tokens);
    } catch {
      // The answer is paid for; the larger hold simply stays.
      console.error("demo chat: settlement failed");
    }
  }

  const reply = splitSuggestions(answer, { readOnly: true });

  return {
    ...reply,
    answer: stripEmDashes(reply.answer).trim().slice(0, CHAT_MAX_ANSWER_CHARS),
    actions: [],
  };
}
