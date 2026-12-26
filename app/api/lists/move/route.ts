import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { listMoveSchema } from "@/lib/lists/schema";
import { moveList } from "@/lib/supabase/lists";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function internalError(route: string, error: unknown): Response {
  console.error(
    `${route} failed:`,
    error instanceof Error ? error.name : "unknown error",
  );
  return apiError("internal_error", 500);
}

/**
 * POST /api/lists/move — refile one list and persist its target container's
 * complete order (the moved list included) in one transaction. The RPC also
 * renumbers the source container.
 */
export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const parsed = listMoveSchema.safeParse(await parseJson(request));
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const result = await moveList({
      listId: parsed.data.list_id,
      folderId: parsed.data.folder_id,
      ids: parsed.data.ids,
    });
    if (result !== "moved") return apiError("invalid_request", 400);
    return json({ ok: true });
  } catch (error) {
    return internalError("POST /api/lists/move", error);
  }
}
