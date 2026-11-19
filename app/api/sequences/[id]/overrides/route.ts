import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { blankOverride } from "@/lib/sequences/overrides";
import { sequenceRecipientOverrideSchema } from "@/lib/sequences/schema";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import {
  deleteStepOverride,
  getSequence,
  readSteps,
  saveStepOverride,
} from "@/lib/supabase/sequences";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_SCHEMA = z.uuid();
const STEP_POSITION_SCHEMA = z.coerce.number().int().min(0);

interface SequenceOverridesRouteContext {
  params: Promise<{ id: string }>;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

function noStore(status: number): Response {
  return new Response(null, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

/**
 * Validates that the sequence is still a draft, the step position exists, and
 * the lead is part of the wizard's audience snapshot.
 */
async function assertOverrideTarget(
  sequenceId: string,
  stepPosition: number,
  leadId: string,
): Promise<void> {
  const sequence = await getSequence(sequenceId);
  if (sequence === null) throw new DataError("sequence_not_found");
  if (sequence.status !== "draft") throw new DataError("sequence_not_draft");
  if (!sequence.audience_lead_ids.includes(leadId)) {
    throw new DataError("invalid_audience");
  }

  const steps = await readSteps(sequenceId);
  if (!steps.some((step) => step.position === stepPosition)) {
    throw new DataError("invalid_steps");
  }
}

/**
 * PUT /api/sequences/:id/overrides — saves one recipient's subject/body for
 * one step. Draft only. A blank field is stored as null so the step remains
 * the fallback for that part; sending both blank removes the override.
 */
export async function PUT(
  request: Request,
  context: SequenceOverridesRouteContext,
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

  const parsed = sequenceRecipientOverrideSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  const stepPosition = parsed.data.step_position;
  const leadId = parsed.data.lead_id;
  const subject = blankOverride(parsed.data.subject);
  const bodyHtml = blankOverride(parsed.data.body);

  try {
    await assertOverrideTarget(id, stepPosition, leadId);

    if (subject === null && bodyHtml === null) {
      await deleteStepOverride({
        sequenceId: id,
        stepPosition,
        leadId,
      });
      return json({ override: null });
    }

    await saveStepOverride({
      sequenceId: id,
      stepPosition,
      leadId,
      subject,
      body: bodyHtml,
    });

    return json({
      override: {
        step_position: stepPosition,
        lead_id: leadId,
        subject,
        body: bodyHtml,
      },
    });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("PUT /api/sequences/:id/overrides", error);
    return apiError("internal_error", 500);
  }
}

/**
 * DELETE /api/sequences/:id/overrides?step_position=&lead_id= — removes one
 * recipient's override so the step renders unchanged again.
 */
export async function DELETE(
  request: Request,
  context: SequenceOverridesRouteContext,
): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const { id } = await context.params;
  if (!ID_SCHEMA.safeParse(id).success) {
    return apiError("sequence_not_found", 404);
  }

  const params = new URL(request.url).searchParams;
  // Coercion would turn a missing parameter into 0 and delete the opener's
  // override; require the raw value first.
  const rawStepPosition = params.get("step_position");
  const stepPosition =
    rawStepPosition === null || rawStepPosition.trim() === ""
      ? null
      : STEP_POSITION_SCHEMA.safeParse(rawStepPosition);
  const leadId = ID_SCHEMA.safeParse(params.get("lead_id"));
  if (stepPosition === null || !stepPosition.success || !leadId.success) {
    return apiError("invalid_request", 400, {
      field_errors: { step_position: "Send a step and a lead." },
    });
  }

  try {
    await assertOverrideTarget(id, stepPosition.data, leadId.data);
    await deleteStepOverride({
      sequenceId: id,
      stepPosition: stepPosition.data,
      leadId: leadId.data,
    });
    return noStore(204);
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("DELETE /api/sequences/:id/overrides", error);
    return apiError("internal_error", 500);
  }
}
