import { NextResponse } from "next/server";

import { apiOwnerGate } from "@/lib/api/owner";
import { findMessageByRfc822Id, sendMessage } from "@/lib/gmail/client";
import { GmailApiError, isInvalidGrant } from "@/lib/gmail/errors";
import { formatEmailHtml, formatEmailText } from "@/lib/email/html";
import { buildMessage } from "@/lib/gmail/mime";
import type { SpikeSend } from "@/lib/gmail/types";
import { getMailboxAccess } from "@/lib/spike/access";
import { isSpikeUnlocked, lockedResponse } from "@/lib/spike/guard";
import { sendSpikeSchema } from "@/lib/spike/schema";
import { getMailbox, setMailboxStatus } from "@/lib/supabase/mailboxes";
import { insertSpikeSend, markSpikeFailed, markSpikeSent } from "@/lib/supabase/spike-sends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" } as const;

/**
 * Keeps Google's response body out of the client payload: GmailApiError's
 * message can carry it, so prefer the short reason.
 */
function safeErrorText(error: unknown): string {
  if (error instanceof GmailApiError) {
    return (error.reason ?? "gmail_send_failed").slice(0, 200);
  }
  if (error instanceof Error) return error.name.slice(0, 200);
  return "send_failed";
}

/**
 * A send can fail after Gmail accepted the message. Network errors, timeouts,
 * 429s and 5xx responses are ambiguous: never mark them failed, never resend
 * automatically, and reconcile against Gmail Sent first.
 */
function isAmbiguousSendError(error: unknown): boolean {
  if (!(error instanceof GmailApiError)) return true;
  return error.retryable || error.status === 0 || error.status === 408;
}

function internalError(): Response {
  return NextResponse.json(
    { error: "internal_error" },
    { status: 500, headers: NO_STORE },
  );
}

export async function POST(request: Request): Promise<Response> {
  const denied = await apiOwnerGate();
  if (denied !== null) return denied;

  if (!(await isSpikeUnlocked())) return lockedResponse();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400, headers: NO_STORE });
  }

  const parsed = sendSpikeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400, headers: NO_STORE });
  }

  const { mailbox_id, to, subject, body: text } = parsed.data;

  let mailbox;
  try {
    mailbox = await getMailbox(mailbox_id);
  } catch {
    return internalError();
  }
  if (!mailbox) {
    return NextResponse.json({ error: "mailbox_not_found" }, { status: 404, headers: NO_STORE });
  }
  if (mailbox.status !== "active") {
    return NextResponse.json(
      { error: "mailbox_not_active", status: mailbox.status },
      { status: 409, headers: NO_STORE },
    );
  }

  let built: ReturnType<typeof buildMessage>;
  try {
    // The same two parts a real send carries; the typed text is one div per line.
    const lines = text
      .split(/\r?\n/)
      .map((line) => `<div>${line.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</div>`)
      .join("");
    built = buildMessage({
      from: mailbox.address,
      to,
      subject,
      body: formatEmailText(lines),
      html: formatEmailHtml(lines),
    });
  } catch {
    return NextResponse.json({ error: "invalid_message" }, { status: 400, headers: NO_STORE });
  }

  // Record before sending: a crash after the Gmail call must still leave the
  // RFC 822 Message-ID durable, and we never send an unrecorded message.
  let spike: SpikeSend;
  try {
    spike = await insertSpikeSend({
      mailboxId: mailbox.id,
      toEmail: to,
      subject,
      rfc822MessageId: built.rfc822MessageId,
    });
  } catch {
    return NextResponse.json({ error: "record_failed" }, { status: 500, headers: NO_STORE });
  }

  let accessToken: string;
  try {
    ({ accessToken } = await getMailboxAccess(mailbox.id));
  } catch (error) {
    // The token refresh failed before any send attempt, so this is definite.
    const message = safeErrorText(error);
    try {
      await markSpikeFailed(spike.id, message);
    } catch {
      // Preserve the original failure.
    }
    if (isInvalidGrant(error)) {
      try {
        await setMailboxStatus(mailbox.id, "paused");
      } catch {
        // Best effort.
      }
    }
    return NextResponse.json({ error: "send_failed", message }, { status: 502, headers: NO_STORE });
  }

  let sent: { id: string; threadId: string };
  try {
    sent = await sendMessage(accessToken, built.raw);
  } catch (error) {
    const message = safeErrorText(error);

    if (isAmbiguousSendError(error)) {
      // Gmail may have accepted the message. Reconcile by Message-ID before
      // saying anything. The row stays `sending`, and the caller is told not
      // to resend; a retry must be a human decision after checking Gmail.
      let found: Awaited<ReturnType<typeof findMessageByRfc822Id>> = null;
      try {
        found = await findMessageByRfc822Id(accessToken, built.rfc822MessageId);
      } catch {
        found = null;
      }

      if (found) {
        let persisted = true;
        try {
          await markSpikeSent(spike.id, {
            gmailMessageId: found.id,
            threadId: found.threadId,
          });
        } catch {
          // The send happened. Report that the record could not be saved so the
          // console shows its do-not-resend warning instead of success.
          persisted = false;
        }
        return NextResponse.json(
          {
            ok: true,
            persisted,
            reconciled: true,
            gmail_message_id: found.id,
            thread_id: found.threadId,
            rfc822_message_id: built.rfc822MessageId,
          },
          { headers: NO_STORE },
        );
      }

      return NextResponse.json(
        {
          ok: false,
          ambiguous: true,
          error: "send_ambiguous",
          message,
          rfc822_message_id: built.rfc822MessageId,
          guidance:
            "The send status is unknown. Check Gmail Sent before sending again; do not resend automatically.",
        },
        { status: 202, headers: NO_STORE },
      );
    }

    if (isInvalidGrant(error)) {
      try {
        await setMailboxStatus(mailbox.id, "paused");
      } catch {
        // Best effort.
      }
    }

    try {
      await markSpikeFailed(spike.id, message);
    } catch {
      // The send already failed; do not mask it with a persistence error.
    }
    return NextResponse.json({ error: "send_failed", message }, { status: 502, headers: NO_STORE });
  }

  try {
    await markSpikeSent(spike.id, { gmailMessageId: sent.id, threadId: sent.threadId });
  } catch {
    // The message is out. Report the ids so the caller never retries a send.
    return NextResponse.json(
      {
        ok: true,
        persisted: false,
        gmail_message_id: sent.id,
        thread_id: sent.threadId,
        rfc822_message_id: spike.rfc822_message_id,
      },
      { headers: NO_STORE },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      persisted: true,
      spike_send: {
        ...spike,
        status: "sent",
        gmail_message_id: sent.id,
        thread_id: sent.threadId,
      },
    },
    { headers: NO_STORE },
  );
}
