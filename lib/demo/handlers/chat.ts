import {
  appendExchange,
  chatRenameSchema,
  chatTitle,
  cleanTurns,
} from "@/lib/chat/history";
import type { ChatResponse, ChatTurn } from "@/lib/chat/schema";

import { buildChatSnapshot } from "../chat-source";
import { demoError, demoJson, type DemoRoute } from "../router";
import { getDemoState, updateDemoState } from "../store";
import type { DemoChatResponse } from "../types";
import { applyChatOps } from "./chat-ops";

/** Keeps the answered question in the tab, as the app does in its database. */
function saveExchange(
  chatId: string | null | undefined,
  question: string,
  { answer, actions }: ChatResponse,
): { id: string; title: string } {
  return updateDemoState((draft) => {
    const found = draft.chats.find((chat) => chat.id === chatId);
    const chat = found ?? {
      id: crypto.randomUUID(),
      title: chatTitle(question),
      turns: [],
    };
    chat.turns = appendExchange(chat.turns, question, answer, actions);
    draft.chats = [chat, ...draft.chats.filter((row) => row.id !== chat.id)];
    return { id: chat.id, title: chat.title };
  });
}

// A string, since the compile target rejects named groups in a regex literal.
const CHAT_PATH = new RegExp("^/api/chats/(?<id>[^/]+)$");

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

      const { ops = [], ...reply } =
        (await response.json()) as DemoChatResponse;
      const failed = await applyChatOps(ops);
      const answered: ChatResponse =
        failed === 0
          ? reply
          : {
              ...reply,
              actions: [
                ...reply.actions,
                "Some changes could not be applied in this tab",
              ],
            };
      if (!answered.answer) return demoJson(answered);
      return demoJson({
        ...answered,
        chat: saveExchange(chat_id, question, answered),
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
