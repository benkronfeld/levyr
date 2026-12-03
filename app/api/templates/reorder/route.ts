import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { reorderTemplates } from "@/lib/supabase/templates";
import { templateOrderSchema } from "@/lib/templates/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/templates/reorder — the complete Templates-page order, first row
 * first. The first id becomes the default template.
 */
export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const body = await parseJson(request);
  const parsed = templateOrderSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const ok = await reorderTemplates(parsed.data.ids);
    if (!ok) return apiError("invalid_request", 400);
    return json({ ok: true });
  } catch {
    console.error("POST /api/templates/reorder failed");
    return apiError("internal_error", 500);
  }
}
