import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { companyTagSchema } from "@/lib/companies/schema";
import { addCompanyTag, removeCompanyTag } from "@/lib/supabase/companies";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const uuidSchema = z.uuid();

interface CompanyTagsRouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(scope: string, error: unknown): void {
  console.error(
    `${scope}:`,
    error instanceof Error ? error.name : "unknown error",
  );
}

export async function POST(
  request: Request,
  context: CompanyTagsRouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("company_not_found", 404);
  }

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Enter a valid JSON object." },
    });
  }

  const parsed = companyTagSchema.safeParse(body);

  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const tag = await addCompanyTag(id, parsed.data.tag_id);
    return json({ ok: true, tag });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("POST /api/companies/:id/tags failed", error);
    return apiError("internal_error", 500);
  }
}

export async function DELETE(
  request: Request,
  context: CompanyTagsRouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return apiError("company_not_found", 404);
  }

  const url = new URL(request.url);
  const parsed = companyTagSchema.safeParse({
    tag_id: url.searchParams.get("tag_id") ?? undefined,
  });

  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    await removeCompanyTag(id, parsed.data.tag_id);
    return new Response(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("DELETE /api/companies/:id/tags failed", error);
    return apiError("internal_error", 500);
  }
}
