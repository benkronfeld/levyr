import "server-only";

import { generateWithTools, isDeepseekConfigured } from "@/lib/ai/deepseek";
import { getSettings } from "@/lib/supabase/settings";
import { withUsageFeature } from "@/lib/usage/context";

import { chatActions, type ActionLog } from "./actions";
import { chatInstructions } from "./prompts";
import { guardAfterReplies } from "./reply-guard";
import { stripEmDashes } from "./punctuation";
import { isBlockedQuestion, REFUSAL } from "./safety";
import { CHAT_MAX_ANSWER_CHARS, type ChatRequest, type ChatResponse } from "./schema";
import { splitSuggestions } from "./suggestions";
import { chatTools } from "./tools";

/** DeepSeek has no key or model configured. */
export class ChatUnavailableError extends Error {
  constructor() {
    super("The chat model is not configured");
    this.name = "ChatUnavailableError";
  }
}

/** Answers the last request of a conversation. The route saves the exchange. */
export async function answerChat(
  request: ChatRequest,
  options: { signal?: AbortSignal; now?: Date } = {},
): Promise<ChatResponse> {
  if (!isDeepseekConfigured()) throw new ChatUnavailableError();
  if (isBlockedQuestion(request.messages.at(-1)?.content ?? "")) {
    return { answer: REFUSAL, actions: [] };
  }

  const settings = await getSettings();
  const log: ActionLog = { actions: [] };
  let answer: string;

  try {
    answer = await withUsageFeature("chatbox", () =>
      generateWithTools({
        instructions: chatInstructions({
          now: options.now ?? new Date(),
          timeZone: settings.timezone,
        }),
        messages: request.messages,
        tools: guardAfterReplies(chatTools(), chatActions(log)),
        maxSteps: 10,
        signal: options.signal,
      }),
    );
  } catch (error) {
    // Changes already made must still be reported, and not repeated by a retry.
    if (log.actions.length === 0) throw error;
    answer = "I stopped before finishing. What was done is listed below.";
  }

  const reply = splitSuggestions(answer);

  // The next request sends this turn back, so it must pass the schema.
  return {
    ...reply,
    answer:
      stripEmDashes(reply.answer).trim().slice(0, CHAT_MAX_ANSWER_CHARS) ||
      "Done.",
    actions: log.actions.map(stripEmDashes),
  };
}
