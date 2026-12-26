import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { prepareCompany } from "@/lib/companies/ensure";
import { leadUpdateSchema } from "@/lib/leads/schema";
import { deleteLead, getLead, updateLead } from "@/lib/supabase/leads";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Room for filling a newly named company before the response. */
export const maxDuration = 300;

const ID_SCHEMA = z.uuid();
const DUPLICATE_EMAIL_MESSAGE = "A lead with this email already exists.";
const LEAD_IN_ENROLLMENTS_MESSAGE =
  "This lead has already been emailed in a signal that is still running and cannot be deleted.";

interface LeadRouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** GET /api/leads/:id */
export async function GET(
  _request: Request,
  context: LeadRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("lead_not_found", 404);
  }

  try {
    const lead = await getLead(id);
    if (lead === null) return apiError("lead_not_found", 404);
    return json({ lead });
  } catch (error) {
    logFailure("GET /api/leads/:id", error);
    return apiError("internal_error", 500);
  }
}

export async function PATCH(
  request: Request,
  context: LeadRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("lead_not_found", 404);
  }

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = leadUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const { company } = parsed.data;
    if (company) {
      // Only a changed name is looked up, before its card can show.
      const current = await getLead(id);
      if (current !== null && current.company !== company) {
        await prepareCompany(company, current);
      }
    }
    const lead = await updateLead(id, parsed.data);
    if (lead === null) return apiError("lead_not_found", 404);
    return json({ lead });
  } catch (error) {
    if (error instanceof DataError) {
      if (error.code === "duplicate_email") {
        return apiError("duplicate_email", 409, {
          message: DUPLICATE_EMAIL_MESSAGE,
        });
      }
      if (error.code === "invalid_list") {
        return apiError("invalid_list", 400);
      }
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("PATCH /api/leads/:id", error);
    return apiError("internal_error", 500);
  }
}

export async function DELETE(
  _request: Request,
  context: LeadRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("lead_not_found", 404);
  }

  try {
    const deleted = await deleteLead(id);
    if (!deleted) return apiError("lead_not_found", 404);

    return new Response(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof DataError) {
      if (error.code === "lead_in_enrollments") {
        return apiError("lead_in_enrollments", 409, {
          message: LEAD_IN_ENROLLMENTS_MESSAGE,
        });
      }
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("DELETE /api/leads/:id", error);
    return apiError("internal_error", 500);
  }
}
