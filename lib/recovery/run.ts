import "server-only";

import { recordAppError } from "@/lib/health/record";
import type { RecoveryRequest, RecoveryResult } from "@/lib/health/recovery-schema";
import {
  reactivateEnrollment,
  reconcileMessage,
  requeueMessage,
  rerunPoll,
} from "@/lib/recovery/actions";
import { insertRecoveryAction } from "@/lib/supabase/recovery";

function perform(request: RecoveryRequest): Promise<RecoveryResult> {
  switch (request.action) {
    case "reconcile_message":
      return reconcileMessage(request.id);
    case "requeue_message":
      return requeueMessage(request.id);
    case "reactivate_enrollment":
      return reactivateEnrollment(request.id);
    case "rerun_poll":
      return rerunPoll();
  }
}

/** Runs one recovery action and writes it to the audit trail, however it ends. */
export async function runRecovery(request: RecoveryRequest): Promise<RecoveryResult> {
  const targetId = request.action === "rerun_poll" ? null : request.id;
  const audit = async (outcome: "done" | "refused" | "error", detail: string) => {
    try {
      await insertRecoveryAction({ action: request.action, targetId, outcome, detail });
    } catch (error) {
      // The action already happened; its result must still reach the owner.
      console.error("recovery audit failed:", error instanceof Error ? error.name : "unknown error");
    }
  };

  let result: RecoveryResult;
  try {
    result = await perform(request);
  } catch (error) {
    await audit("error", "The action failed part way. Check the record before retrying.");
    await recordAppError({
      scope: "api",
      code: "recovery_failed",
      message: "A recovery action failed.",
      context: { action: request.action, id: targetId },
    });
    throw error;
  }
  await audit(result.outcome, result.message);
  return result;
}
