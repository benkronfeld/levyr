import { z } from "zod";

import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, json, parseJson } from "@/lib/api/responses";
import { settleChanges } from "@/lib/chat/groups";
import { applyChatOps } from "@/lib/chat/proposals";
import { decideProposal, recordProposalResult } from "@/lib/supabase/chats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const paramsSchema = z.object({ id: z.uuid(), proposal: z.uuid() });
const decisionSchema = z.strictObject({ approve: z.boolean() });

/** Approves or cancels the changes an answer prepared. Each applies once. */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string; proposal: string }> },
): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  const params = paramsSchema.safeParse(await context.params);
  const body = decisionSchema.safeParse(await parseJson(request));
  if (!params.success || !body.success) {
    return apiError("invalid_request", 400);
  }
  const { id, proposal } = params.data;
  const { approve } = body.data;

  try {
    // Marked first, so a second press finds nothing left to apply.
    const held = await decideProposal(id, proposal, approve);
    if (held === null) return apiError("proposal_not_found", 404);

    const result = approve
      ? settleChanges(
          held.done,
          held.steps,
          held.ops,
          await applyChatOps(held.ops),
        )
      : { actions: [], failures: [] };
    // The changes are made; a failed note of them must not report otherwise.
    if (approve) {
      await recordProposalResult(id, proposal, result).catch(() => {
        console.error("Failed to record the approved chat changes");
      });
    }
    return json({
      actions: result.actions,
      proposal: {
        id: proposal,
        status: approve ? "done" : "cancelled",
        steps: held.steps,
        failures: result.failures,
      },
    });
  } catch (error) {
    console.error(
      "POST chat proposal failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("internal_error", 500);
  }
}
