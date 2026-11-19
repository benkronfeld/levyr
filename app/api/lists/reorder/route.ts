import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { listReorderSchema } from "@/lib/lists/schema";
import { reorderLists } from "@/lib/supabase/lists";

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
 * POST /api/lists/reorder — persist the full list order for one container
 * (a folder id, or null for unfiled) as positions 0..n-1. The ids must be
 * exactly the current sibling set.
 */
export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const parsed = listReorderSchema.safeParse(await parseJson(request));
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const ok = await reorderLists(
      parsed.data.type,
      parsed.data.folder_id,
      parsed.data.ids,
    );
    if (!ok) return apiError("invalid_request", 400);
    return json({ ok: true });
  } catch (error) {
    return internalError("POST /api/lists/reorder", error);
  }
}
