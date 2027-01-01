/** Saved Dashboard chats. Client-safe: no network or database access. */

import { z } from "zod";

import type { ChatOp } from "./ops";
import { stripEmDashes } from "./punctuation";
import type { ChatProposal, ChatTurn } from "./schema";

export const CHAT_TITLE_MAX_CHARS = 200;
/** The oldest turns of a very long chat are dropped beyond this. */
export const CHAT_STORED_TURNS = 200;
/** How many chats the sidebar lists. */
export const CHAT_LIST_LIMIT = 100;

export type StoredTurn = ChatTurn & {
  actions?: string[];
  proposal?: ChatProposal;
  /** The changes a pending proposal will make, and their names once made. */
  ops?: ChatOp[];
  done?: string[];
};

export interface ChatSummary {
  id: string;
  title: string;
}

/** Saved answers as shown: ones stored before the rule may hold em dashes. */
export function cleanTurns(turns: readonly StoredTurn[]): StoredTurn[] {
  return turns.map((turn) =>
    turn.role === "user"
      ? turn
      : {
          ...turn,
          content: stripEmDashes(turn.content),
          ...(turn.actions ? { actions: turn.actions.map(stripEmDashes) } : {}),
        },
  );
}

/** The PATCH /api/chats/:id body. */
export const chatRenameSchema = z.object({
  title: z.string().trim().min(1).max(CHAT_TITLE_MAX_CHARS),
});

/** A chat is named after its first question, on one line. */
export function chatTitle(question: string): string {
  const line = question.replace(/\s+/g, " ").trim();
  if (line.length <= CHAT_TITLE_MAX_CHARS) return line;
  return `${line.slice(0, CHAT_TITLE_MAX_CHARS - 1).trimEnd()}…`;
}

/** Adds one answered question to a conversation, keeping whole exchanges. */
export function appendExchange(
  turns: readonly StoredTurn[],
  question: string,
  answer: string,
  actions: readonly string[],
  proposal?: ChatProposal,
  held?: { ops: readonly ChatOp[]; done: readonly string[] },
): StoredTurn[] {
  const next: StoredTurn[] = [
    ...turns,
    { role: "user", content: question },
    {
      role: "assistant",
      content: answer,
      ...(actions.length > 0 ? { actions: [...actions] } : {}),
      ...(proposal ? { proposal } : {}),
      ...(held ? { ops: [...held.ops], done: [...held.done] } : {}),
    },
  ];
  return next.slice(-CHAT_STORED_TURNS);
}
