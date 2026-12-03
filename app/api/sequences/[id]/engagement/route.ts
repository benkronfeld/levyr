import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import { listEnrollmentMessagePreviews } from "@/lib/supabase/engagement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_SCHEMA = z.uuid();

interface SequenceRouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/**
 * GET /api/sequences/:id/engagement?enrollment_id=<uuid> — one contact's
 * outbound messages for the Engagement tab's expandable row. Scheduled and
 * sending messages are rendered here, so `no-store` keeps the preview current.
 */
export async function GET(
  request: Request,
  context: SequenceRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!UUID_SCHEMA.safeParse(id).success) {
    return apiError("sequence_not_found", 404);
  }

  const enrollmentId = new URL(request.url).searchParams.get("enrollment_id");
  if (enrollmentId === null || !UUID_SCHEMA.safeParse(enrollmentId).success) {
    return apiError("invalid_request", 400, {
      field_errors: { enrollment_id: "Choose a valid contact." },
    });
  }

  try {
    const messages = await listEnrollmentMessagePreviews(id, enrollmentId);
    if (messages === null) return apiError("enrollment_not_found", 404);
    return json({ messages });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("GET /api/sequences/:id/engagement", error);
    return apiError("internal_error", 500);
  }
}
