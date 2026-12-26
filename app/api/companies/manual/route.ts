import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import {
  scheduleCompanyBio,
  scheduleCompanyFacts,
  scheduleCompanyLogo,
  scheduleCompanySize,
} from "@/lib/bio/schedule";
import { companyManualSchema } from "@/lib/companies/schema";
import { applyCompanyTags } from "@/lib/import/csv-service";
import { createCompany } from "@/lib/supabase/companies";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Add company: saves exactly what was typed, with no enrichment of the fields. */
export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const body = await parseJson(request);
  if (body === null) return apiError("invalid_request", 400);

  const parsed = companyManualSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const { tags, ...input } = parsed.data;
    const company = await createCompany(input);
    await applyCompanyTags(company.id, tags ?? null);
    scheduleCompanyBio(company.id);
    if (!company.size) scheduleCompanySize(company.id);
    if (!company.industry || !company.linkedin_url) {
      scheduleCompanyFacts(company.id);
    }
    scheduleCompanyLogo({
      name: company.name,
      website: company.website,
      saved: true,
    });
    return json({ company }, 201);
  } catch (error) {
    if (error instanceof DataError) {
      const status =
        error.code === "invalid_list" ? 400 : statusForDataError(error.code);
      return apiError(error.code, status);
    }
    console.error(
      "POST /api/companies/manual failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
