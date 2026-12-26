import { NextResponse } from "next/server";

import { isCronAuthorized } from "@/lib/cron/auth";
import { env } from "@/lib/env";
import { type JobReport, pollReport, runWithHeartbeat } from "@/lib/health/heartbeat";
import { recordAppError } from "@/lib/health/record";
import { errorCode } from "@/lib/health/failures";
import { checkMailbox, MailboxCheckError } from "@/lib/spike/check-mailbox";
import { listMailboxes } from "@/lib/supabase/mailboxes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "cache-control": "no-store" } as const;

interface PolledMailbox {
  mailbox_id: string;
  address: string;
  ok: boolean;
  expired?: boolean;
  truncated?: boolean;
  inspected?: number;
  replies?: number;
  bounces?: number;
  replied?: number;
  bounced?: number;
  applied?: number;
  error?: string;
  paused?: boolean;
}

/**
 * Automatic reply/bounce poll. Supabase `pg_cron` calls this every five
 * minutes with `Authorization: Bearer $CRON_SECRET`.
 *
 * Each active mailbox is walked once. New messages are classified, matched to
 * both spike sends (M0 console) and sequence enrollments (M4), and signals are
 * applied as events, enrollment statuses, and cancellations.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isCronAuthorized(request.headers.get("authorization"), env.cronSecret())) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401, headers: NO_STORE });
  }

  try {
    return await runWithHeartbeat("poll", pollMailboxes);
  } catch (error) {
    console.error(
      "POST /api/cron/poll failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return NextResponse.json({ error: "internal_error" }, { status: 500, headers: NO_STORE });
  }
}

async function pollMailboxes(): Promise<JobReport<Response>> {
  const mailboxes = (await listMailboxes()).filter((mailbox) => mailbox.status === "active");

  const results: PolledMailbox[] = [];

  for (const mailbox of mailboxes) {
    try {
      const result = await checkMailbox(mailbox.id, { maxMessages: 50 });
      results.push({
        mailbox_id: mailbox.id,
        address: mailbox.address,
        ok: true,
        expired: result.expired,
        truncated: result.truncated,
        inspected: result.messages.length,
        replies: result.messages.filter(
          (message) => message.kind === "reply" && message.spike_id !== null,
        ).length,
        bounces: result.messages.filter(
          (message) => message.kind === "bounce" && message.spike_id !== null,
        ).length,
        replied: result.replied,
        bounced: result.bounced,
        applied: result.applied,
      });
    } catch (error) {
      if (error instanceof MailboxCheckError) {
        // A paused/invalid mailbox should not stop the others.
        results.push({
          mailbox_id: mailbox.id,
          address: mailbox.address,
          ok: false,
          error: error.code,
          paused: error.paused,
        });
        await recordPollFailure(mailbox.id, error.code);
        continue;
      }

      console.error(
        "POST /api/cron/poll mailbox failed:",
        error instanceof Error ? error.name : "unknown error",
      );
      results.push({
        mailbox_id: mailbox.id,
        address: mailbox.address,
        ok: false,
        error: "internal_error",
      });
      await recordPollFailure(mailbox.id, errorCode(error));
    }
  }

  return {
    ...pollReport(results),
    value: NextResponse.json(
      {
        ok: true,
        checked_at: new Date().toISOString(),
        mailboxes: results,
      },
      { headers: NO_STORE },
    ),
  };
}

async function recordPollFailure(mailboxId: string, code: string): Promise<void> {
  await recordAppError({
    scope: "poll",
    code,
    message: "Checking a mailbox for replies and bounces failed.",
    context: { mailbox_id: mailboxId },
    dedupeKey: `poll:${code}:${mailboxId}`,
  });
}
