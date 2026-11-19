import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { aggregateEngagement } from "@/lib/engagement/aggregate";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import { listEngagementEvents } from "@/lib/supabase/engagement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_SCHEMA = z.uuid();

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/**
 * GET /api/engagement?sequence_id= — one row per engaged enrollment (at least
 * one open or reply), the spec's "contacts who engaged". The sequence detail's
 * Engagement tab uses the every-contact aggregation server-side instead. The
 * service-role key backs the read, so the owner gate runs first; an absent
 * `sequence_id` means every sequence.
 */
export async function GET(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const rawSequenceId = new URL(request.url).searchParams.get("sequence_id");
  let sequenceId: string | null = null;
  // Match /api/inbox: an empty `?sequence_id=` means "all sequences".
  if (rawSequenceId !== null && rawSequenceId !== "") {
    if (!UUID_SCHEMA.safeParse(rawSequenceId).success) {
      return apiError("invalid_request", 400);
    }
    sequenceId = rawSequenceId;
  }

  try {
    const events = await listEngagementEvents(sequenceId);
    return json({ rows: aggregateEngagement(events) });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("GET /api/engagement", error);
    return apiError("internal_error", 500);
  }
}
