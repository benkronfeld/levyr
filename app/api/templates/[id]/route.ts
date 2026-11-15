import { NextResponse } from "next/server";
import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import {
  DataError,
  statusForDataError,
} from "@/lib/supabase/pg-errors";
import { deleteTemplate, updateTemplate } from "@/lib/supabase/templates";
import { templateUpdateSchema } from "@/lib/templates/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_SCHEMA = z.uuid();
const TEMPLATE_IN_USE_MESSAGE =
  "This template is used by a sequence step and cannot be deleted.";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** PATCH /api/templates/:id */
export async function PATCH(
  request: Request,
  context: RouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("template_not_found", 404);
  }

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = templateUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const template = await updateTemplate(id, parsed.data);
    if (template === null) return apiError("template_not_found", 404);
    return json({ template });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("PATCH /api/templates/:id", error);
    return apiError("internal_error", 500);
  }
}

/** DELETE /api/templates/:id */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("template_not_found", 404);
  }

  try {
    const deleted = await deleteTemplate(id);
    if (!deleted) return apiError("template_not_found", 404);

    return new NextResponse(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof DataError) {
      if (error.code === "template_in_use") {
        return apiError("template_in_use", 409, {
          message: TEMPLATE_IN_USE_MESSAGE,
        });
      }
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("DELETE /api/templates/:id", error);
    return apiError("internal_error", 500);
  }
}
