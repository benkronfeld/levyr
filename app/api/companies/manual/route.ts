import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { generateCompanyBio } from "@/lib/bio/service";
import { lookupCompanyLogo } from "@/lib/companies/logo-lookup";
import { companyManualSchema } from "@/lib/companies/schema";
import { applyCompanyTags } from "@/lib/import/csv-service";
import { createCompany } from "@/lib/supabase/companies";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Add company: saves exactly what was typed and finds only its logo (and bio),
 * both before answering, so the row appears complete.
 */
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
    // Neither is worth failing a saved company over.
    await Promise.allSettled([
      // With no website, the site is searched for by name, for the logo only.
      lookupCompanyLogo({
        name: company.name,
        website: company.website,
        saved: Boolean(company.website),
        retryMiss: true,
      }),
      generateCompanyBio(company.id),
    ]);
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
