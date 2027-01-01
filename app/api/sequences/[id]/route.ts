import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { sequenceUpdateSchema, windowOrderIsValid } from "@/lib/sequences/schema";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import {
  deleteSequence,
  getSequence,
  getSequenceDetail,
  updateSequenceDraft,
} from "@/lib/supabase/sequences";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_SCHEMA = z.uuid();

interface SequenceRouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** GET /api/sequences/:id — the detail payload. */
export async function GET(
  _request: Request,
  context: SequenceRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("sequence_not_found", 404);
  }

  try {
    const detail = await getSequenceDetail(id);
    if (detail === null) return apiError("sequence_not_found", 404);
    return json(detail);
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("GET /api/sequences/:id", error);
    return apiError("internal_error", 500);
  }
}

/**
 * PATCH /api/sequences/:id — settings update. Only the name can change after
 * launch; anything else is `sequence_not_draft` (409), whose user copy lives in
 * `lib/api/error-copy`.
 */
export async function PATCH(
  request: Request,
  context: SequenceRouteContext,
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

  const parsed = sequenceUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    // The schema can only check order when both times are supplied; a partial
    // window update is validated against the stored row here so a bad pair is
    // a 400, not a check-constraint 500.
    if (
      parsed.data.window_start !== undefined ||
      parsed.data.window_end !== undefined
    ) {
      const current = await getSequence(id);
      if (current === null) return apiError("sequence_not_found", 404);

      const merged = {
        window_start: parsed.data.window_start ?? current.window_start,
        window_end: parsed.data.window_end ?? current.window_end,
      };
      if (!windowOrderIsValid(merged)) {
        return apiError("invalid_request", 400, {
          field_errors: { window_end: "End time must be after start time." },
        });
      }
    }

    const sequence = await updateSequenceDraft(id, parsed.data);
    if (sequence === null) return apiError("sequence_not_found", 404);
    return json({ sequence });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("PATCH /api/sequences/:id", error);
    return apiError("internal_error", 500);
  }
}

/**
 * DELETE /api/sequences/:id — deletes any sequence. An active sequence is
 * paused first; a send already in flight is `sequence_send_in_flight` (409).
 */
export async function DELETE(
  _request: Request,
  context: SequenceRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("sequence_not_found", 404);
  }

  try {
    const deleted = await deleteSequence(id);
    if (!deleted) return apiError("sequence_not_found", 404);

    return new Response(null, {
      status: 204,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("DELETE /api/sequences/:id", error);
    return apiError("internal_error", 500);
  }
}
