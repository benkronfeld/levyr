import "server-only";

import { generateWithTools, isAiConfigured } from "@/lib/ai/engine";
import { getSettings } from "@/lib/supabase/settings";
import { withUsageFeature } from "@/lib/usage/context";

import { chatActions, type ActionLog } from "./actions";
import { groupChanges } from "./groups";
import type { ChatOp } from "./ops";
import { chatInstructions } from "./prompts";
import { recordingStore } from "./proposals";
import { stripEmDashes } from "./punctuation";
import { guardAfterReplies } from "./reply-guard";
import { isBlockedQuestion, REFUSAL } from "./safety";
import {
  CHAT_MAX_ANSWER_CHARS,
  type ChatRequest,
  type ChatResponse,
} from "./schema";
import { splitSuggestions } from "./suggestions";
import { chatTools } from "./tools";

/** DeepSeek has no key or model configured. */
export class ChatUnavailableError extends Error {
  constructor() {
    super("The chat model is not configured");
    this.name = "ChatUnavailableError";
  }
}

export interface ChatAnswer extends ChatResponse {
  /** With `proposal`: the changes that wait for the owner, and their names once made. */
  held?: { ops: ChatOp[]; done: string[] };
}

/** Answers the last request of a conversation. The route saves the exchange. */
export async function answerChat(
  request: ChatRequest,
  options: { signal?: AbortSignal; now?: Date } = {},
): Promise<ChatAnswer> {
  if (!isAiConfigured()) throw new ChatUnavailableError();
  if (isBlockedQuestion(request.messages.at(-1)?.content ?? "")) {
    return { answer: REFUSAL, actions: [] };
  }

  const settings = await getSettings();
  const plan: string[] = [];
  const log: ActionLog = { actions: [], plan };
  const ops: ChatOp[] = [];
  let answer: string;

  try {
    answer = await withUsageFeature("chatbox", () =>
      generateWithTools({
        instructions: chatInstructions({
          now: options.now ?? new Date(),
          timeZone: settings.timezone,
        }),
        messages: request.messages,
        tools: guardAfterReplies(
          chatTools(),
          groupChanges(chatActions(log, recordingStore(ops)), log, ops),
        ),
        maxSteps: 10,
        disableThinking: true,
        signal: options.signal,
      }),
    );
  } catch (error) {
    // What was already prepared is still offered.
    if (ops.length === 0) throw error;
    answer = "I stopped before finishing. What I would do is listed below.";
  }

  const reply = splitSuggestions(answer);

  // The next request sends this turn back, so it must pass the schema.
  return {
    ...reply,
    answer:
      stripEmDashes(reply.answer).trim().slice(0, CHAT_MAX_ANSWER_CHARS) ||
      (ops.length > 0 ? "Here is what I will do." : "Done."),
    actions: [],
    ...(ops.length > 0
      ? {
          held: { ops, done: log.actions.map(stripEmDashes) },
          proposal: {
            id: crypto.randomUUID(),
            status: "pending" as const,
            steps: plan.map(stripEmDashes),
          },
        }
      : {}),
  };
}
