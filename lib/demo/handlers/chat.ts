import { settleChanges } from "@/lib/chat/groups";
import {
  appendExchange,
  chatRenameSchema,
  chatTitle,
  cleanTurns,
} from "@/lib/chat/history";
import { z } from "zod";
import type { ChatResponse, ChatTurn } from "@/lib/chat/schema";

import { buildChatSnapshot } from "../chat-source";
import { demoError, demoJson, type DemoRoute } from "../router";
import { getDemoState, updateDemoState } from "../store";
import type { DemoChatOp, DemoChatResponse } from "../types";
import { applyChatOps } from "./chat-ops";

/** Keeps the answered question in the tab, as the app does in its database. */
function saveExchange(
  chatId: string | null | undefined,
  question: string,
  { answer, actions, proposal }: ChatResponse,
  held: { ops: DemoChatOp[]; done: string[] },
): { id: string; title: string } {
  return updateDemoState((draft) => {
    const found = draft.chats.find((chat) => chat.id === chatId);
    const chat = found ?? {
      id: crypto.randomUUID(),
      title: chatTitle(question),
      turns: [],
    };
    chat.turns = appendExchange(
      chat.turns,
      question,
      answer,
      actions,
      proposal,
    );
    if (proposal) chat.proposals = { ...chat.proposals, [proposal.id]: held };
    draft.chats = [chat, ...draft.chats.filter((row) => row.id !== chat.id)];
    return { id: chat.id, title: chat.title };
  });
}

// A string, since the compile target rejects named groups in a regex literal.
const CHAT_PATH = new RegExp("^/api/chats/(?<id>[^/]+)$");
const PROPOSAL_PATH = new RegExp(
  "^/api/chats/(?<id>[^/]+)/proposals/(?<proposal>[^/]+)$",
);
const decisionSchema = z.strictObject({ approve: z.boolean() });

export const chatRoutes: DemoRoute[] = [
  // The one call that leaves the tab: the question and a snapshot of its data.
  {
    method: "POST",
    pattern: /^\/api\/chat$/,
    handle: async ({ body, signal, serverFetch }) => {
      const { chat_id, messages } = (body ?? {}) as {
        chat_id?: string | null;
        messages?: ChatTurn[];
      };
      const response = await serverFetch("/api/demo/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          messages,
          snapshot: buildChatSnapshot(getDemoState()),
        }),
        signal,
      });
      const question = messages?.at(-1)?.content;
      if (!response.ok || question === undefined) return response;

      const {
        ops = [],
        plan = [],
        ...reply
      } = (await response.json()) as DemoChatResponse;
      // Nothing changes yet: the changes wait for the Approve button.
      const answered: ChatResponse =
        ops.length === 0
          ? reply
          : {
              ...reply,
              actions: [],
              proposal: {
                id: crypto.randomUUID(),
                status: "pending",
                steps: plan,
              },
            };
      if (!answered.answer) return demoJson(answered);
      return demoJson({
        ...answered,
        chat: saveExchange(chat_id, question, answered, {
          ops,
          done: reply.actions,
        }),
      });
    },
  },
  {
    method: "POST",
    pattern: PROPOSAL_PATH,
    handle: async ({ params, body }) => {
      const parsed = decisionSchema.safeParse(body);
      if (!parsed.success) return demoError("invalid_request", 400);
      const { approve } = parsed.data;

      // Closed before anything is applied, so a second press finds nothing.
      const held = updateDemoState((draft) => {
        const chat = draft.chats.find((row) => row.id === params.id);
        const turn = chat?.turns.find(
          (row) => row.proposal?.id === params.proposal,
        );
        const waiting = chat?.proposals?.[params.proposal];
        if (!turn?.proposal || !waiting) return null;
        if (turn.proposal.status !== "pending") return null;
        turn.proposal = {
          ...turn.proposal,
          status: approve ? "done" : "cancelled",
        };
        return waiting;
      });
      if (held === null) return demoError("proposal_not_found", 404);

      const failed = approve ? await applyChatOps(held.ops) : [];
      return updateDemoState((draft) => {
        const turn = draft.chats
          .find((row) => row.id === params.id)
          ?.turns.find((row) => row.proposal?.id === params.proposal);
        if (!turn?.proposal) return demoError("chat_not_found", 404);
        if (approve) {
          const result = settleChanges(
            held.done,
            turn.proposal.steps,
            held.ops,
            failed,
          );
          turn.actions = result.actions;
          turn.proposal = { ...turn.proposal, failures: result.failures };
        }
        return demoJson({ actions: turn.actions, proposal: turn.proposal });
      });
    },
  },
  {
    method: "GET",
    pattern: /^\/api\/chats$/,
    handle: () =>
      demoJson({
        chats: getDemoState().chats.map(({ id, title }) => ({ id, title })),
      }),
  },
  {
    method: "GET",
    pattern: CHAT_PATH,
    handle: ({ params }) => {
      const chat = getDemoState().chats.find((row) => row.id === params.id);
      return chat
        ? demoJson({ turns: cleanTurns(chat.turns) })
        : demoError("chat_not_found", 404);
    },
  },
  {
    method: "PATCH",
    pattern: CHAT_PATH,
    handle: ({ params, body }) => {
      const parsed = chatRenameSchema.safeParse(body);
      if (!parsed.success) return demoError("invalid_request", 400);
      return updateDemoState((draft) => {
        const chat = draft.chats.find((row) => row.id === params.id);
        if (chat === undefined) return demoError("chat_not_found", 404);
        chat.title = parsed.data.title;
        return demoJson({ chat: { id: chat.id, title: chat.title } });
      });
    },
  },
  {
    method: "DELETE",
    pattern: CHAT_PATH,
    handle: ({ params }) => {
      updateDemoState((draft) => {
        draft.chats = draft.chats.filter((row) => row.id !== params.id);
      });
      return new Response(null, { status: 204 });
    },
  },
];
