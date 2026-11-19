import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { sequenceStepsSchema } from "@/lib/sequences/schema";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import { replaceSequenceSteps } from "@/lib/supabase/sequences";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_SCHEMA = z.uuid();

interface SequenceStepsRouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/**
 * PUT /api/sequences/:id/steps — replace every step of a draft through the
 * `replace_sequence_steps` RPC. A launched sequence is `sequence_not_draft`
 * (409); a bad payload is `invalid_steps` (400); a missing template is
 * `template_not_found` (404).
 */
export async function PUT(
  request: Request,
  context: SequenceStepsRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("sequence_not_found", 404);
  }

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = sequenceStepsSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const count = await replaceSequenceSteps(
      id,
      parsed.data.steps,
      parsed.data.removed_positions ?? [],
      parsed.data.step_count_before,
      parsed.data.step_save_id,
    );
    return json({ count });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("PUT /api/sequences/:id/steps", error);
    return apiError("internal_error", 500);
  }
}
