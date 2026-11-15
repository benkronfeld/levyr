import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { NO_STORE, apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { listUpdateSchema } from "@/lib/lists/schema";
import { deleteList, updateList } from "@/lib/supabase/lists";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function internalError(route: string, error: unknown): Response {
  console.error(
    `${route} failed:`,
    error instanceof Error ? error.name : "unknown error",
  );
  return apiError("internal_error", 500);
}

/**
 * An invalid folder reference is a client input error (400), not a state
 * conflict; all other product codes use the shared mapping.
 */
function dataErrorResponse(error: DataError): Response {
  const status =
    error.code === "invalid_folder" ? 400 : statusForDataError(error.code);
  return apiError(error.code, status);
}

/** PATCH /api/lists/:id — rename and/or refile. */
export async function PATCH(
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
  const parsed = listUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const list = await updateList(id, parsed.data);
    if (list === null) return apiError("list_not_found", 404);
    return json({ list });
  } catch (error) {
    if (error instanceof DataError) return dataErrorResponse(error);
    return internalError("PATCH /api/lists/:id", error);
  }
}

/** DELETE /api/lists/:id — memberships cascade. */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) {
    return apiError("list_not_found", 404);
  }

  try {
    const removed = await deleteList(id);
    if (!removed) return apiError("list_not_found", 404);
    return new Response(null, { status: 204, headers: NO_STORE });
  } catch (error) {
    return internalError("DELETE /api/lists/:id", error);
  }
}
