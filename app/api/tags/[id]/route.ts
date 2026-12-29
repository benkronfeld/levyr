import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import { deleteTag, updateTagColor } from "@/lib/supabase/tags";
import { tagColorUpdateSchema } from "@/lib/tags/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.uuid();

interface TagRouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(scope: string, error: unknown): void {
  console.error(
    `${scope}:`,
    error instanceof Error ? error.name : "unknown error",
  );
}

/** PATCH /api/tags/:id — stores the tag's palette color (null = automatic). */
export async function PATCH(
  request: Request,
  context: TagRouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("tag_not_found", 404);
  }

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Enter a valid JSON object." },
    });
  }

  const parsed = tagColorUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const tag = await updateTagColor(id, parsed.data.color);
    if (tag === null) return apiError("tag_not_found", 404);
    return json({ tag });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("PATCH /api/tags/:id failed", error);
    return apiError("internal_error", 500);
  }
}

/** DELETE /api/tags/:id — removes the tag from every company, permanently. */
export async function DELETE(
  _request: Request,
  context: TagRouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("tag_not_found", 404);
  }

  try {
    if (!(await deleteTag(id))) return apiError("tag_not_found", 404);
    return json({ ok: true });
  } catch (error) {
    logFailure("DELETE /api/tags/:id failed", error);
    return apiError("internal_error", 500);
  }
}
