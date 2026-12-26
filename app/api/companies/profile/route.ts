import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { getUnsavedCompanyProfile } from "@/lib/supabase/profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NAME_SCHEMA = z.string().trim().min(1).max(200);

/** GET /api/companies/profile?name= — a company that is not saved. */
export async function GET(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const name = NAME_SCHEMA.safeParse(
    new URL(request.url).searchParams.get("name"),
  );
  if (!name.success) return apiError("invalid_request", 400);

  try {
    return json({ profile: await getUnsavedCompanyProfile(name.data) });
  } catch (error) {
    console.error(
      "GET /api/companies/profile failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
