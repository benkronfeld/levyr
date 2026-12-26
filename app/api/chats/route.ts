import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { listChats } from "@/lib/supabase/chats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  try {
    return json({ chats: await listChats() });
  } catch (error) {
    console.error(
      "GET /api/chats failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("internal_error", 500);
  }
}
