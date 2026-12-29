import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json, parseJson } from "@/lib/api/responses";
import { chatRenameSchema } from "@/lib/chat/history";
import { deleteChat, getChatTurns, renameChat } from "@/lib/supabase/chats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_SCHEMA = z.uuid();

interface ChatRouteContext {
  params: Promise<{ id: string }>;
}

function failed(operation: string, error: unknown): Response {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown error",
  );
  return apiError("internal_error", 500);
}

export async function GET(
  _request: Request,
  context: ChatRouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) return apiError("chat_not_found", 404);

  try {
    const turns = await getChatTurns(id);
    return turns === null ? apiError("chat_not_found", 404) : json({ turns });
  } catch (error) {
    return failed("GET /api/chats/:id", error);
  }
}

export async function PATCH(
  request: Request,
  context: ChatRouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) return apiError("chat_not_found", 404);

  const parsed = chatRenameSchema.safeParse(await parseJson(request));
  if (!parsed.success) return apiError("invalid_request", 400);

  try {
    const chat = await renameChat(id, parsed.data.title);
    return chat === null ? apiError("chat_not_found", 404) : json({ chat });
  } catch (error) {
    return failed("PATCH /api/chats/:id", error);
  }
}

export async function DELETE(
  _request: Request,
  context: ChatRouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) return apiError("chat_not_found", 404);

  try {
    await deleteChat(id);
    return new Response(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    return failed("DELETE /api/chats/:id", error);
  }
}
