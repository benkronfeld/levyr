import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { scheduleCompanyEnsure, scheduleLeadBio } from "@/lib/bio/schedule";
import { leadCreateSchema } from "@/lib/leads/schema";
import { createLead } from "@/lib/supabase/leads";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Add contact: saves exactly what was typed, with no enrichment of the fields. */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const body = await parseJson(request);
  if (body === null) return apiError("invalid_request", 400);

  const parsed = leadCreateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const lead = await createLead(parsed.data);
    scheduleLeadBio(lead.id);
    if (lead.company) scheduleCompanyEnsure([lead.company]);
    return json({ lead }, 201);
  } catch (error) {
    if (error instanceof DataError) {
      if (error.code === "duplicate_email") {
        return apiError("duplicate_email", 409, {
          message: "A contact with this email already exists.",
        });
      }
      const status =
        error.code === "invalid_list" ? 400 : statusForDataError(error.code);
      return apiError(error.code, status);
    }
    console.error(
      "POST /api/leads/manual failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
