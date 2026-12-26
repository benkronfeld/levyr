import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { nextValidSendTime } from "@/lib/engine/time-window";
import { classifyAudience } from "@/lib/sequences/audience";
import {
  sequenceLaunchSchema,
  FOLLOW_UP_LIMIT_MESSAGE,
  SEQUENCE_MAX_STEPS,
} from "@/lib/sequences/schema";
import { DataError, statusForDataError } from "@/lib/supabase/pg-errors";
import {
  getSequence,
  getSequenceDetail,
  launchSequence,
  loadAudienceByLeadIds,
  loadAudienceSignals,
} from "@/lib/supabase/sequences";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ID_SCHEMA = z.uuid();

interface SequenceLaunchRouteContext {
  params: Promise<{ id: string }>;
}

/** The launch summary the wizard shows after a successful launch. */
interface LaunchResponseResult {
  /** Unique lead ids in the request. */
  requested: number;
  /** Leads the RPC enrolled and gave a step-0 message. */
  enrolled: number;
  /** Classification blocks merged with the RPC's race-loser ids. */
  blocked: number;
  /** Included leads that had been emailed within the warning window. */
  warned: number;
  messages_created: number;
}

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/**
 * POST /api/sequences/:id/launch — re-classifies the explicit lead snapshot,
 * schedules the first send with `nextValidSendTime`, then lets
 * `launch_sequence()` enroll and create step-0 messages atomically.
 */
export async function POST(
  request: Request,
  context: SequenceLaunchRouteContext,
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

  const parsed = sequenceLaunchSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const sequence = await getSequence(id);
    if (sequence === null) return apiError("sequence_not_found", 404);

    const detail = await getSequenceDetail(id);
    if (detail === null) return apiError("sequence_not_found", 404);
    if (detail.steps.length === 0) {
      return apiError("sequence_no_steps", 400);
    }
    if (detail.steps.length > SEQUENCE_MAX_STEPS) {
      return apiError("invalid_request", 400, {
        field_errors: { steps: FOLLOW_UP_LIMIT_MESSAGE },
      });
    }
    if (sequence.status !== "draft") {
      return apiError("sequence_not_draft", 409);
    }

    const now = new Date();
    const audience = await loadAudienceByLeadIds(parsed.data.lead_ids);
    const signals = await loadAudienceSignals(
      audience.map((lead) => lead.id),
      now,
    );
    const classification = classifyAudience(audience, signals, now);

    const eligible = [
      ...classification.buckets.included,
      ...classification.buckets.warned,
    ];
    if (eligible.length === 0) {
      return apiError("no_eligible_leads", 400, { ...classification });
    }

    let scheduledAt: Date;
    try {
      scheduledAt = nextValidSendTime(
        now,
        {
          timezone: sequence.timezone,
          windowDays: sequence.window_days,
          windowStart: sequence.window_start,
          windowEnd: sequence.window_end,
        },
        now,
      );
    } catch {
      return apiError("invalid_request", 400, {
        field_errors: {
          window_end: "Check the send window and try again.",
        },
      });
    }

    const rpc = await launchSequence(
      id,
      eligible.map((entry) => entry.lead.id),
      scheduledAt.toISOString(),
    );

    // The RPC blocks leads that raced into an active enrollment after the
    // classification; merge those ids with the classification's blocked bucket.
    const blockedIds = new Set<string>(rpc.blocked_lead_ids);
    for (const entry of classification.buckets.blocked) {
      blockedIds.add(entry.lead.id);
    }

    const result: LaunchResponseResult = {
      requested: new Set(parsed.data.lead_ids).size,
      enrolled: rpc.enrolled_lead_ids.length,
      blocked: blockedIds.size,
      warned: classification.counts.warned,
      messages_created: rpc.messages_created,
    };

    const launched = await getSequence(id);
    return json({ result, sequence: launched });
  } catch (error) {
    if (error instanceof DataError) {
      return apiError(error.code, statusForDataError(error.code));
    }
    logFailure("POST /api/sequences/:id/launch", error);
    return apiError("internal_error", 500);
  }
}
