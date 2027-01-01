import "server-only";

import {
  appendExchange,
  CHAT_LIST_LIMIT,
  chatTitle,
  cleanTurns,
  type ChatSummary,
  type StoredTurn,
} from "@/lib/chat/history";
import type { ChatOp } from "@/lib/chat/ops";
import type { ChatProposal } from "@/lib/chat/schema";
import { supabaseAdmin } from "@/lib/supabase/admin";

function chatError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

const SAVE_ATTEMPTS = 3;

/** Saved chats, most recently used first. */
export async function listChats(): Promise<ChatSummary[]> {
  const { data, error } = await supabaseAdmin()
    .from("chats")
    .select("id,title")
    .order("updated_at", { ascending: false })
    .limit(CHAT_LIST_LIMIT);

  if (error) throw chatError("listChats", error.message);
  return (data ?? []) as ChatSummary[];
}

export async function getChatTurns(id: string): Promise<StoredTurn[] | null> {
  const { data, error } = await supabaseAdmin()
    .from("chats")
    .select("turns")
    .eq("id", id)
    .maybeSingle();

  if (error) throw chatError("getChatTurns", error.message);
  return data === null ? null : cleanTurns(data.turns as StoredTurn[]);
}

/**
 * Saves one answered question, starting a chat when `chatId` is null. Returns
 * null when the chat was deleted meanwhile, so it is not brought back.
 */
export async function saveExchange(input: {
  chatId: string | null;
  question: string;
  answer: string;
  actions: readonly string[];
  proposal?: ChatProposal;
  held?: { ops: readonly ChatOp[]; done: readonly string[] };
}): Promise<ChatSummary | null> {
  const { chatId, question, answer, actions, proposal, held } = input;

  if (chatId === null) {
    const { data, error } = await supabaseAdmin()
      .from("chats")
      .insert({
        title: chatTitle(question),
        turns: appendExchange([], question, answer, actions, proposal, held),
      })
      .select("id,title")
      .single();
    if (error) throw chatError("saveExchange", error.message);
    return data as ChatSummary;
  }

  // The turns are appended by read then write, so the write only applies to
  // the row version that was read; another tab's answer means reading again.
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
    const read = await supabaseAdmin()
      .from("chats")
      .select("turns,updated_at")
      .eq("id", chatId)
      .maybeSingle();
    if (read.error) throw chatError("saveExchange", read.error.message);
    if (read.data === null) return null;

    const turns = cleanTurns(read.data.turns as StoredTurn[]);
    const { data, error } = await supabaseAdmin()
      .from("chats")
      .update({
        turns: appendExchange(turns, question, answer, actions, proposal, held),
        updated_at: new Date().toISOString(),
      })
      .eq("id", chatId)
      .eq("updated_at", read.data.updated_at as string)
      .select("id,title")
      .maybeSingle();
    if (error) throw chatError("saveExchange", error.message);
    if (data !== null) return data as ChatSummary;
  }

  throw chatError("saveExchange", "the chat kept changing");
}

/** Null when the chat no longer exists. The list order is left alone. */
export async function renameChat(
  id: string,
  title: string,
): Promise<ChatSummary | null> {
  const { data, error } = await supabaseAdmin()
    .from("chats")
    .update({ title })
    .eq("id", id)
    .select("id,title")
    .maybeSingle();
  if (error) throw chatError("renameChat", error.message);
  return data as ChatSummary | null;
}

export async function deleteChat(id: string): Promise<void> {
  const { error } = await supabaseAdmin().from("chats").delete().eq("id", id);
  if (error) throw chatError("deleteChat", error.message);
}

/**
 * Rewrites the turn holding a proposal, only against the row version read.
 * Null when `change` refuses, or the chat or proposal is gone.
 */
async function updateProposalTurn<T>(
  chatId: string,
  proposalId: string,
  change: (turn: StoredTurn) => { turn: StoredTurn; value: T } | null,
): Promise<T | null> {
  for (let attempt = 0; attempt < SAVE_ATTEMPTS; attempt += 1) {
    const read = await supabaseAdmin()
      .from("chats")
      .select("turns,updated_at")
      .eq("id", chatId)
      .maybeSingle();
    if (read.error) throw chatError("updateProposal", read.error.message);
    if (read.data === null) return null;

    const turns = read.data.turns as StoredTurn[];
    const index = turns.findIndex((turn) => turn.proposal?.id === proposalId);
    const changed = index < 0 ? null : change(turns[index]);
    if (changed === null) return null;

    const { data, error } = await supabaseAdmin()
      .from("chats")
      .update({
        turns: turns.with(index, changed.turn),
        updated_at: new Date().toISOString(),
      })
      .eq("id", chatId)
      .eq("updated_at", read.data.updated_at as string)
      .select("id")
      .maybeSingle();
    if (error) throw chatError("updateProposal", error.message);
    if (data !== null) return changed.value;
  }
  throw chatError("updateProposal", "the chat kept changing");
}

/** Closes a pending proposal and hands back what it holds, once. */
export function decideProposal(
  chatId: string,
  proposalId: string,
  approve: boolean,
): Promise<{ ops: ChatOp[]; done: string[]; steps: string[] } | null> {
  return updateProposalTurn(chatId, proposalId, (turn) => {
    const { proposal, ops = [], done = [], ...rest } = turn;
    if (proposal?.status !== "pending") return null;
    return {
      turn: {
        ...rest,
        proposal: { ...proposal, status: approve ? "done" : "cancelled" },
      },
      value: { ops, done, steps: proposal.steps },
    };
  });
}

/** Lists the changes made under the answer that proposed them. */
export async function recordProposalResult(
  chatId: string,
  proposalId: string,
  { actions, failures }: { actions: string[]; failures: string[] },
): Promise<void> {
  await updateProposalTurn(chatId, proposalId, (turn) => ({
    turn: {
      ...turn,
      actions,
      proposal: { ...turn.proposal!, failures },
    },
    value: true,
  }));
}
