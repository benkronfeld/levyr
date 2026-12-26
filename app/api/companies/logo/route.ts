import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json, parseJson } from "@/lib/api/responses";
import { lookupCompanyLogo } from "@/lib/companies/logo-lookup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BODY_SCHEMA = z.object({
  name: z.string().trim().min(1).max(200),
  website: z.string().max(500).nullable(),
  saved: z.boolean(),
});

/** POST /api/companies/logo — may spend one web search, so never a GET. */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const body = BODY_SCHEMA.safeParse(await parseJson(request));
  if (!body.success) return apiError("invalid_request", 400);

  try {
    return json({ logo: await lookupCompanyLogo(body.data) });
  } catch (error) {
    console.error(
      "POST /api/companies/logo failed:",
      error instanceof Error ? error.name : "unknown_error",
    );
    return apiError("internal_error", 500);
  }
}
