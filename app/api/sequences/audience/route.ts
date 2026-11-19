import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { classifyAudience } from "@/lib/sequences/audience";
import { sequenceAudienceSchema } from "@/lib/sequences/schema";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import {
  loadAudienceForLists,
  loadAudienceSignals,
} from "@/lib/supabase/sequences";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/**
 * POST /api/sequences/audience — classifies every lead in the selected lists
 * into included / warned / blocked / suppressed. Used by the wizard's first
 * stage before a draft exists, so it is stateless.
 */
export async function POST(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = sequenceAudienceSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const now = new Date();
    const audience = await loadAudienceForLists(parsed.data.list_ids);
    const signals = await loadAudienceSignals(
      audience.map((lead) => lead.id),
      now,
    );
    const classification = classifyAudience(audience, signals, now);
    return json(classification);
  } catch (error) {
    if (error instanceof DataError) {
      // A bad or non-leads list is a request problem, not a conflict.
      if (error.code === "invalid_list") {
        return apiError("invalid_list", 400);
      }
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("POST /api/sequences/audience", error);
    return apiError("internal_error", 500);
  }
}
