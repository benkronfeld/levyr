import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json } from "@/lib/api/responses";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import { resumeSequence } from "@/lib/supabase/sequences";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_SCHEMA = z.uuid();

interface SequenceResumeRouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/**
 * POST /api/sequences/:id/resume — clears `paused_at` on an active sequence.
 * Idempotent: resuming a running sequence returns it unchanged.
 */
export async function POST(
  _request: Request,
  context: SequenceResumeRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("sequence_not_found", 404);
  }

  try {
    const sequence = await resumeSequence(id);
    if (sequence === null) return apiError("sequence_not_found", 404);
    return json({ sequence });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("POST /api/sequences/:id/resume", error);
    return apiError("internal_error", 500);
  }
}
