import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { scheduleCompanyEnsure } from "@/lib/companies/schedule";
import { companyUpdateSchema } from "@/lib/companies/schema";
import { deleteCompany, updateCompany } from "@/lib/supabase/companies";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Room for filling a newly named company after the response. */
export const maxDuration = 60;

const uuidSchema = z.uuid();

interface CompanyRouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(scope: string, error: unknown): void {
  console.error(
    `${scope}:`,
    error instanceof Error ? error.name : "unknown error",
  );
}

function isUuid(value: string): boolean {
  return uuidSchema.safeParse(value).success;
}

export async function PATCH(
  request: Request,
  context: CompanyRouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const { id } = await context.params;
  if (!isUuid(id)) return apiError("company_not_found", 404);

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Enter a valid JSON object." },
    });
  }

  const parsed = companyUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const company = await updateCompany(id, parsed.data);
    if (company === null) return apiError("company_not_found", 404);
    // A website the owner just cleared is not searched for again.
    const renamed = parsed.data.name !== undefined;
    const sited = parsed.data.website !== undefined;
    if ((renamed || sited) && !(sited && !company.website)) {
      scheduleCompanyEnsure([company.name]);
    }
    return json({ company });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("PATCH /api/companies/:id failed", error);
    return apiError("internal_error", 500);
  }
}

export async function DELETE(
  _request: Request,
  context: CompanyRouteContext,
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const { id } = await context.params;
  if (!isUuid(id)) return apiError("company_not_found", 404);

  try {
    const deleted = await deleteCompany(id);
    if (!deleted) return apiError("company_not_found", 404);
    return new Response(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("DELETE /api/companies/:id failed", error);
    return apiError("internal_error", 500);
  }
}
