import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { deleteChat, getChatTurns } from "@/lib/supabase/chats";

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
