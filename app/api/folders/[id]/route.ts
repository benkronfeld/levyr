import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { NO_STORE, apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { folderUpdateSchema } from "@/lib/lists/schema";
import { deleteFolder, updateFolder } from "@/lib/supabase/folders";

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

/** PATCH /api/folders/:id — rename. */
export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) {
    return apiError("folder_not_found", 404);
  }

  const body = await parseJson(request);
  const parsed = folderUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const folder = await updateFolder(id, parsed.data);
    if (folder === null) return apiError("folder_not_found", 404);
    return json({ folder });
  } catch (error) {
    return internalError("PATCH /api/folders/:id", error);
  }
}

/** DELETE /api/folders/:id — its lists become unfiled (FK set null). */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied) return denied;

  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) {
    return apiError("folder_not_found", 404);
  }

  try {
    const removed = await deleteFolder(id);
    if (!removed) return apiError("folder_not_found", 404);
    return new Response(null, { status: 204, headers: NO_STORE });
  } catch (error) {
    return internalError("DELETE /api/folders/:id", error);
  }
}
