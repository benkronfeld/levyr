import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { NO_STORE, apiError } from "@/lib/api/responses";
import { removeListMember } from "@/lib/supabase/lists";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string; memberId: string }>;
}

/** DELETE /api/lists/:id/members/:memberId — idempotent removal. */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const { id, memberId } = await context.params;
  if (!z.uuid().safeParse(id).success) {
    return apiError("list_not_found", 404);
  }
  if (!z.uuid().safeParse(memberId).success) {
    return apiError("member_not_found", 404);
  }

  try {
    await removeListMember(id, memberId);
    return new Response(null, { status: 204, headers: NO_STORE });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    console.error(
      "DELETE /api/lists/:id/members/:memberId failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("internal_error", 500);
  }
}
