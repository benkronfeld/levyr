import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { folderReorderSchema } from "@/lib/lists/schema";
import { reorderFolders } from "@/lib/supabase/folders";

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
 * POST /api/folders/reorder — persist the full folder order for one type as
 * positions 0..n-1. The ids must be exactly the current sibling set.
 */
export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const parsed = folderReorderSchema.safeParse(await parseJson(request));
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const ok = await reorderFolders(parsed.data.type, parsed.data.ids);
    if (!ok) return apiError("invalid_request", 400);
    return json({ ok: true });
  } catch (error) {
    return internalError("POST /api/folders/reorder", error);
  }
}
