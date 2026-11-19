import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { memberOrderSchema } from "@/lib/lists/member-order-schema";
import { reorderListMembers } from "@/lib/supabase/members-order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/lists/:id/reorder — move one list member before or after another
 * and rewrite the list's positions. The body is `{ moved_id, before_id }` or
 * `{ moved_id, after_id }`; exactly one anchor is required.
 */
export async function POST(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) {
    return apiError("list_not_found", 404);
  }

  const body = await parseJson(request);
  const parsed = memberOrderSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const result = await reorderListMembers(
      id,
      parsed.data.moved_id,
      parsed.data.anchor,
    );

    if (!result.ok) {
      return result.error === "list_not_found"
        ? apiError("list_not_found", 404)
        : apiError("invalid_request", 400);
    }

    return json({ ok: true });
  } catch {
    console.error("POST /api/lists/:id/reorder failed");
    return apiError("internal_error", 500);
  }
}
