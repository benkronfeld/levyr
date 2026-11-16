import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { sequenceSettingsSchema } from "@/lib/sequences/schema";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import {
  createSequence,
  listSequencesWithMetrics,
} from "@/lib/supabase/sequences";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** GET /api/sequences — every sequence with metrics and derived state. */
export async function GET(): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  try {
    const sequences = await listSequencesWithMetrics();
    return json({ sequences });
  } catch (error) {
    logFailure("GET /api/sequences", error);
    return apiError("internal_error", 500);
  }
}

/**
 * POST /api/sequences — creates a draft. The settings schema defaults the
 * mailbox, window, timezone, and opt-out flag, so `{ name, category }` is a
 * valid body for the wizard's first stage.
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

  const parsed = sequenceSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const sequence = await createSequence(parsed.data);
    return json({ sequence }, 201);
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("POST /api/sequences", error);
    return apiError("internal_error", 500);
  }
}
