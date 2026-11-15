import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { listMemberSchema } from "@/lib/lists/schema";
import { addListMember } from "@/lib/supabase/lists";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/** POST /api/lists/:id/members — add a lead or company to the list. */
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
  const parsed = listMemberSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const type = await addListMember(id, parsed.data.member_id);
    return json({ ok: true, type });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    console.error(
      "POST /api/lists/:id/members failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("internal_error", 500);
  }
}
