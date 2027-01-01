/** Request and response of `POST /api/chat`. Client-safe. */

import { z } from "zod";

export const CHAT_MAX_TURNS = 12;
export const CHAT_MAX_QUESTION_CHARS = 2_000;
export const CHAT_MAX_ANSWER_CHARS = 8_000;

const turnSchema = z.discriminatedUnion("role", [
  z.object({
    role: z.literal("user"),
    content: z.string().trim().min(1).max(CHAT_MAX_QUESTION_CHARS),
  }),
  z.object({
    role: z.literal("assistant"),
    content: z.string().min(1).max(CHAT_MAX_ANSWER_CHARS),
  }),
]);

export const chatRequestSchema = z.object({
  /** The saved chat being continued; absent or null starts a new one. */
  chat_id: z.uuid().nullish(),
  /** Oldest first; the last turn is the new question. */
  messages: z
    .array(turnSchema)
    .min(1)
    .max(CHAT_MAX_TURNS)
    .refine((turns) => turns.at(-1)?.role === "user", {
      message: "The last turn must be a question.",
    }),
});

export type ChatTurn = z.infer<typeof turnSchema>;
export type ChatRequest = z.infer<typeof chatRequestSchema>;

/** Changes the chat has prepared; nothing happens until the owner approves. */
export interface ChatProposal {
  id: string;
  status: "pending" | "done" | "cancelled";
  /** What approving will do, one line per change. */
  steps: string[];
  /** After approving: the lines that did not fully happen. */
  failures?: string[];
}

export interface ChatResponse {
  answer: string;
  /** Changes already made while answering. */
  actions: string[];
  /** Set instead of `actions` when the changes wait for the owner. */
  proposal?: ChatProposal;
  /** Follow-up questions for this conversation; never saved. */
  suggestions?: string[];
  /** Where the exchange was saved; null when it was not. */
  chat?: { id: string; title: string } | null;
}
