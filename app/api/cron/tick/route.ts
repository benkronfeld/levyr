import { apiError, json } from "@/lib/api/responses";
import { isCronAuthorized } from "@/lib/cron/auth";
import {
  reconcileStuckMessages,
  resumePendingAfterSend,
} from "@/lib/engine/reconcile";
import { claimDueMessage, sendClaimedMessage } from "@/lib/engine/send";
import { env } from "@/lib/env";
import { runWithHeartbeat, tickCounters } from "@/lib/health/heartbeat";
import { recordAppError } from "@/lib/health/record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * The sending tick. Supabase `pg_cron` calls this every minute with
 * `Authorization: Bearer $CRON_SECRET`.
 *
 * Reconcile first (never resend), then claim at most one due message and try
 * to send it. The response is compact: ids and the outcome only, never message
 * content or credentials.
 */
export async function POST(request: Request): Promise<Response> {
  if (
    !isCronAuthorized(request.headers.get("authorization"), env.cronSecret())
  ) {
    return apiError("unauthorized", 401);
  }

  try {
    return await runWithHeartbeat("tick", async () => {
      const reconciled = await reconcileStuckMessages();
      if (reconciled.failed > 0) {
        await recordAppError({
          scope: "reconcile",
          code: "send_unconfirmed",
          message:
            "A send could not be confirmed, so its sequence was stopped.",
          context: { count: reconciled.failed },
        });
      }
      const resumed = await resumePendingAfterSend();
      const message = await claimDueMessage();

      if (message === null) {
        return {
          value: json({ ok: true, claimed: false, reconciled, resumed }),
          outcome: "ok",
          counters: tickCounters({ reconciled, resumed, outcome: null }),
          errorCode: null,
        };
      }

      const outcome = await sendClaimedMessage(message);
      return {
        value: json({
          ok: true,
          claimed: true,
          outcome,
          message_id: message.messageId,
          mailbox_id: message.mailboxId,
          reconciled,
          resumed,
        }),
        outcome: "ok",
        counters: tickCounters({ reconciled, resumed, outcome }),
        errorCode: null,
      };
    });
  } catch (error) {
    console.error(
      "POST /api/cron/tick failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("internal_error", 500);
  }
}
