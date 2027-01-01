import "server-only";

import type { ToolSet } from "ai";

import { generateWithTools, isAiConfigured } from "@/lib/ai/engine";
import { chatActions, type ActionLog } from "@/lib/chat/actions";
import { chatInstructions } from "@/lib/chat/prompts";
import { groupChanges } from "@/lib/chat/groups";
import { guardAfterReplies } from "@/lib/chat/reply-guard";
import { stripEmDashes } from "@/lib/chat/punctuation";
import { CHAT_MAX_ANSWER_CHARS, type ChatTurn } from "@/lib/chat/schema";
import { splitSuggestions } from "@/lib/chat/suggestions";
import { chatTools } from "@/lib/chat/tools";
import { isBlockedQuestion, REFUSAL } from "@/lib/chat/safety";
import { TAVILY_USD_PER_CREDIT, usageCostUsd } from "@/lib/usage/pricing";

import { reserveBudget } from "./budget";
import { demoActionStore } from "./chat-actions";
import { snapshotSource, type ChatSnapshot } from "./chat-source";
import { visitorSearchMeter } from "./find-service";
import { searchMeter } from "./search-meter";
import { trackSpend } from "./spend";
import type { DemoChatOp, DemoChatResponse } from "./types";

/**
 * One demo question, paid from a visitor's credit. The most it can cost is held
 * first and replaced by the real cost afterwards. Nothing here is stored or
 * logged except amounts and token counts.
 */

/** The only model the ceiling below is priced for. */
export const DEMO_MODEL = "deepseek-flash";

export const MAX_STEPS = 6;
export const MAX_OUTPUT_TOKENS = 1_200;
/** Instructions plus messages of one step; a larger step is never sent. */
export const MAX_INPUT_BYTES = 60_000;
/** Allowance for the tool definitions; a test holds them under it. */
export const TOOL_DEFINITION_BYTES = 12_000;
/** All tool results of one question together. */
export const TOOL_RESULT_BYTES = 24_000;
/** Earlier turns beyond this are dropped. */
export const HISTORY_BYTES = 8_000;

/** A Monday inside DeepSeek's peak hours, when prices double. */
const PEAK = new Date("2026-01-05T02:00:00Z");

/*
 * A token is at least one byte, so a step's input tokens are at most
 * 60,000 + 12,000 = 72,000. At the peak price of an uncached token:
 *   input  72,000 x $0.30/M = $0.02160
 *   output  1,200 x $1.20/M = $0.00144
 *   one step                 = $0.02304
 *   6 steps                  = $0.13824
 * plus one web search a step = $0.04800
 *                              $0.18624 held per question.
 */
export const RESERVE_USD =
  MAX_STEPS * TAVILY_USD_PER_CREDIT +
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
      "chat_unavailable" | "demo_credit_exhausted" | "demo_access_blocked",
  ) {
    super(code);
    this.name = "DemoChatError";
  }
}

/**
 * The app's own tools, reading the snapshot and recording each change for the
 * tab. As in the app, nothing sends, and nothing changes after replies are read.
 */
export function demoTools(
  snapshot: ChatSnapshot,
  log: ActionLog = { actions: [] },
  ops: DemoChatOp[] = [],
  now?: Date,
): ToolSet {
  const read: ToolSet = chatTools(snapshotSource(snapshot, now));

  let used = 0;
  // One step can ask for many searches at once; the hold covers this many.
  let researched = 0;
  const limited = Object.fromEntries(
    Object.entries(read).map(([name, definition]) => {
      const execute = definition.execute!;
      return [
        name,
        {
          ...definition,
          execute: async (...args: Parameters<typeof execute>) => {
            if (name === "research_contact" && ++researched > MAX_STEPS) {
              return {
                error: "That is the most research one question allows.",
              };
            }
            const result: unknown = await execute(...args);
            // The search itself only says that it failed.
            if (
              searchMeter.getStore()?.exhausted &&
              name === "research_contact"
            ) {
              return { error: "This demo's web searches are used up." };
            }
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
  return guardAfterReplies(
    limited,
    groupChanges(chatActions(log, demoActionStore(snapshot, ops)), log, ops),
  );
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
}): Promise<DemoChatResponse> {
  if (!isAiConfigured() || process.env.DEEPSEEK_MODEL !== DEMO_MODEL) {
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

  const plan: string[] = [];
  const log: ActionLog = { actions: [], plan };
  const ops: DemoChatOp[] = [];
  const meter = visitorSearchMeter(input.inviteId);

  const generate = () =>
    generateWithTools({
      instructions: chatInstructions({
        now: new Date(),
        timeZone: input.snapshot.timeZone,
        demo: true,
      }),
      messages: trimTurns(input.messages),
      tools: demoTools(input.snapshot, log, ops),
      maxSteps: MAX_STEPS,
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      maxInputBytes: MAX_INPUT_BYTES,
      disableThinking: true,
      signal: input.signal,
    });

  // The hold becomes the real cost, of a failed question too.
  const answer = await trackSpend(reservation.charge_id, async () => {
    try {
      return await searchMeter.run(meter, generate);
    } catch (error) {
      // As in the app, changes already made are still reported.
      if (log.actions.length === 0) throw error;
      return "I stopped before finishing. What I would do is listed below.";
    }
  });

  const reply = splitSuggestions(answer);

  return {
    ...reply,
    answer:
      stripEmDashes(reply.answer).trim().slice(0, CHAT_MAX_ANSWER_CHARS) ||
      (ops.length > 0 ? "Here is what I will do." : "Done."),
    actions: log.actions.map(stripEmDashes),
    ...(ops.length > 0 ? { ops, plan: plan.map(stripEmDashes) } : {}),
  };
}
