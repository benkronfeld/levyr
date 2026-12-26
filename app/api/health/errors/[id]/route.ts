import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { errorActionSchema } from "@/lib/health/recovery-schema";
import { acknowledgeAppError, resolveAppError } from "@/lib/supabase/app-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_SCHEMA = z.uuid();

/** PATCH /api/health/errors/:id  { action: "resolve" | "acknowledge" } */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("error_not_found", 404);
  }

  const body = await parseJson(request);
  const parsed = errorActionSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const found =
      parsed.data.action === "resolve"
        ? await resolveAppError(id)
        : await acknowledgeAppError(id);
    return found ? json({ ok: true }) : apiError("error_not_found", 404);
  } catch (error) {
    console.error(
      "PATCH /api/health/errors/:id failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
