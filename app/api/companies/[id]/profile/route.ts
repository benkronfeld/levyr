import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { getCompanyProfile } from "@/lib/supabase/profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_SCHEMA = z.uuid();

interface CompanyProfileRouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/companies/:id/profile */
export async function GET(
  _request: Request,
  context: CompanyProfileRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("company_not_found", 404);
  }

  try {
    const profile = await getCompanyProfile(id);
    if (profile === null) return apiError("company_not_found", 404);
    return json({ profile });
  } catch (error) {
    console.error(
      "GET /api/companies/:id/profile failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
