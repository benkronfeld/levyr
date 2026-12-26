import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { getPersonProfile } from "@/lib/supabase/profile";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Room for the live Gmail thread reads. */
export const maxDuration = 60;

const ID_SCHEMA = z.uuid();

interface LeadProfileRouteContext {
  params: Promise<{ id: string }>;
}

/** GET /api/leads/:id/profile */
export async function GET(
  _request: Request,
  context: LeadProfileRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("lead_not_found", 404);
  }

  try {
    const profile = await getPersonProfile(id);
    if (profile === null) return apiError("lead_not_found", 404);
    return json({ profile });
  } catch (error) {
    console.error(
      "GET /api/leads/:id/profile failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
