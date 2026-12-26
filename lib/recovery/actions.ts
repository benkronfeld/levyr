import "server-only";

import { reconcileStuckMessage } from "@/lib/engine/reconcile";
import { nextValidSendTime } from "@/lib/engine/time-window";
import { normalizeSubject } from "@/lib/gmail/match";
import type { RecoveryResult } from "@/lib/health/recovery-schema";
import {
  activateEnrollment,
  getAddressHistory,
  getManualReplyIds,
  getRecoveryContext,
  recordFoundSend,
  reopenSequence,
  requeueRow,
  unqueueRow,
  type AddressHistory,
  type RecoveryContext,
  type RecoveryMessage,
} from "@/lib/recovery/data";
import { inspectGmail, type GmailEvidence } from "@/lib/recovery/gmail";
import { SEQUENCE_MAX_STEPS } from "@/lib/sequences/schema";
import { checkMailbox } from "@/lib/spike/check-mailbox";
import { getMailbox, listMailboxes } from "@/lib/supabase/mailboxes";
import { createNextMessage, getMessageById } from "@/lib/supabase/messages";
import { markSequenceCompletedIfDone } from "@/lib/supabase/sequences";

/**
 * The four recovery actions of the Health page. None of them sends an email or
 * can make one go out twice: they record what already happened, or put a row
 * back in the queue for the tick, and they refuse whenever in doubt.
 */

const DAY_MS = 86_400_000;
/** Gmail may not have indexed a send attempted this recently. */
const SETTLE_MS = 10 * 60_000;

const done = (message: string): RecoveryResult => ({ outcome: "done", message });
const refused = (message: string): RecoveryResult => ({ outcome: "refused", message });

export async function reconcileMessage(id: string): Promise<RecoveryResult> {
  const outcome = await reconcileStuckMessage(id);
  if (outcome === null) return refused("This email is not stuck in sending.");
  if (outcome === "reconciled") return done("The email was found in Gmail and recorded as sent.");
  if (outcome === "failed") {
    return done("The send could not be confirmed and is now marked failed. Nothing was resent.");
  }
  return refused("The send could not be confirmed yet. It was left as it is.");
}

export async function rerunPoll(): Promise<RecoveryResult> {
  const active = (await listMailboxes()).filter((mailbox) => mailbox.status === "active");
  if (active.length === 0) return refused("There is no active mailbox to check.");

  let checked = 0;
  for (const mailbox of active) {
    try {
      await checkMailbox(mailbox.id);
      checked += 1;
    } catch (error) {
      console.error("recovery poll failed:", error instanceof Error ? error.name : "unknown error");
    }
  }
  return checked === active.length
    ? done("Checked every active mailbox for replies and bounces.")
    : refused(`Only ${checked} of ${active.length} mailboxes could be checked.`);
}

function searchable(email: string | null | undefined): string | null {
  const address = (email ?? "").trim().toLowerCase();
  // Quotes, brackets and spaces would change the Gmail search.
  return /^[^\s"(){}]+@[^\s"(){}]+$/.test(address) ? address : null;
}

interface Evidence {
  address: string | null;
  history: AddressHistory;
  gmail: GmailEvidence;
}

/** Everything known and everything Gmail shows about who would be emailed. */
async function gatherEvidence(
  context: RecoveryContext,
  row: { to_email: string | null; mailbox_id: string | null } | null,
  rfc822MessageId: string | null,
): Promise<Evidence | RecoveryResult> {
  const { enrollment, lead, sequence, messages } = context;
  const addresses = [
    ...new Set(
      [lead?.email, row?.to_email, ...messages.map((message) => message.to_email)]
        .map(searchable)
        .filter((address): address is string => address !== null),
    ),
  ];
  const mailboxIds = [
    ...new Set(
      [row?.mailbox_id, sequence?.mailbox_id, ...messages.map((message) => message.mailbox_id)]
        .filter((id): id is string => typeof id === "string"),
    ),
  ];
  if (addresses.length === 0 || mailboxIds.length === 0 || enrollment.created_at === null) {
    return refused("Gmail cannot be searched for this contact, so nothing was changed.");
  }

  // A day of margin: every send of this enrollment happened after it began.
  const since = new Date(Date.parse(enrollment.created_at) - DAY_MS);
  const history = await getAddressHistory(addresses, enrollment.id, enrollment.lead_id);
  const known = new Set(history.knownGmailIds);
  for (const message of messages) {
    if (message.gmail_message_id !== null) known.add(message.gmail_message_id);
  }
  for (const id of await getManualReplyIds(mailboxIds, since)) known.add(id);

  const threads = messages.flatMap((message) =>
    message.status === "sent" && message.thread_id !== null && message.mailbox_id !== null
      ? [{ mailboxId: message.mailbox_id, threadId: message.thread_id }]
      : [],
  );

  let gmail: GmailEvidence;
  try {
    gmail = await inspectGmail({
      mailboxIds,
      addresses,
      since,
      knownGmailIds: known,
      threads,
      rfc822MessageId,
    });
  } catch (error) {
    console.error("recovery gmail check failed:", error instanceof Error ? error.name : "unknown error");
    return refused("Gmail could not be checked completely, so nothing was changed.");
  }
  return { address: searchable(lead?.email), history, gmail };
}

/** The first step with no sent email, or null when the sequence is finished. */
function nextUnsentStep(context: RecoveryContext) {
  const sent = new Set(
    context.messages.filter((m) => m.status === "sent").map((m) => m.step_id),
  );
  return (
    context.steps.find((step) => step.position < SEQUENCE_MAX_STEPS && !sent.has(step.id)) ?? null
  );
}

/** Why this contact must not be queued, or null when it is safe. */
async function blockedReason(
  context: RecoveryContext,
  evidence: Evidence,
  sendMailboxId: string | null,
): Promise<string | null> {
  const { history, gmail, address } = evidence;
  if (context.lead === null) return "This contact has been deleted.";
  if (address === null) return "This contact has no usable email address.";
  if (history.bounced || gmail.heard === "bounce") return "Email to this address has bounced.";
  if (history.replied || gmail.heard === "reply") return "This contact has replied.";
  if (history.activeElsewhere) return "This contact is active in another sequence.";
  const { sequence } = context;
  if (sequence === null || !["active", "completed"].includes(sequence.status)) {
    return "This sequence cannot send.";
  }
  if (sequence.paused_at !== null) return "Resume the sequence first.";
  if (context.messages.some((message) => message.status === "sending")) {
    return "An earlier send is still unresolved. Reconcile it first.";
  }
  const mailbox = sendMailboxId === null ? null : await getMailbox(sendMailboxId);
  if (mailbox?.status !== "active") return "Reconnect the sending mailbox first.";
  return null;
}

function sendTime(context: RecoveryContext, desired: Date): string {
  const sequence = context.sequence!;
  return nextValidSendTime(
    desired,
    {
      timezone: sequence.timezone,
      windowDays: sequence.window_days,
      windowStart: sequence.window_start,
      windowEnd: sequence.window_end,
    },
    new Date(),
  ).toISOString();
}

/**
 * Reopens the sequence, then the enrollment. The enrollment goes last: until it
 * is active the tick cannot claim the queued row. Undone if it cannot be.
 */
async function reactivate(
  context: RecoveryContext,
  undo: () => Promise<void>,
): Promise<RecoveryResult | null> {
  const { enrollment } = context;
  const reopened = await reopenSequence(enrollment.sequence_id);
  const result = await activateEnrollment(enrollment.id);
  if (result === "activated") return null;

  await undo();
  if (reopened) await markSequenceCompletedIfDone(enrollment.sequence_id);
  return refused(
    result === "conflict"
      ? "This contact is active in another sequence."
      : "This contact changed while being recovered. Nothing was queued.",
  );
}

export async function requeueMessage(id: string): Promise<RecoveryResult> {
  const row = await getMessageById(id);
  if (row === null) return refused("This email no longer exists.");
  if (row.status !== "failed") return refused("Only a failed email can be queued again.");
  if (row.claimed_at !== null && Date.now() - Date.parse(row.claimed_at) < SETTLE_MS) {
    return refused("This send was attempted moments ago. Try again in ten minutes.");
  }
  if (row.mailbox_id === null) {
    return refused("The mailbox that tried this send is unknown, so it cannot be verified.");
  }

  const context = await getRecoveryContext(row.enrollment_id);
  if (context === null) return refused("This enrollment no longer exists.");
  const evidence = await gatherEvidence(context, row, row.rfc822_message_id);
  if ("outcome" in evidence) return evidence;

  const { unrecorded } = evidence.gmail;
  if (unrecorded.length > 0) return recordFound(row, context, unrecorded);

  const { enrollment } = context;
  if (enrollment.status !== "active" && enrollment.status !== "stopped") {
    return refused(`This contact is ${enrollment.status}, so nothing more is sent.`);
  }
  const blocked = await blockedReason(context, evidence, row.mailbox_id);
  if (blocked !== null) return refused(blocked);
  if (nextUnsentStep(context)?.id !== row.step_id) {
    return refused("This is not the next email of the sequence.");
  }

  const queued = await requeueRow(row.id, "failed", {
    scheduledAt: sendTime(context, new Date()),
    toEmail: evidence.address!,
  });
  if (!queued) return refused("This email changed while being checked.");

  const undo = () => unqueueRow(row.id, "failed", row.error);
  if (enrollment.status === "stopped") {
    const problem = await reactivate(context, undo);
    if (problem !== null) return problem;
  } else {
    await reopenSequence(enrollment.sequence_id);
  }
  return done("The email is queued again. The next tick in the send window sends it.");
}

/** An email Levyr did not record is in Gmail: record it, or leave it alone. */
async function recordFound(
  row: { id: string; mailbox_id: string | null; rendered_subject: string | null; rfc822_message_id: string | null },
  context: RecoveryContext,
  unrecorded: GmailEvidence["unrecorded"],
): Promise<RecoveryResult> {
  const subject = normalizeSubject(row.rendered_subject ?? "");
  const matches = unrecorded.filter(
    (send) =>
      send.mailboxId === row.mailbox_id &&
      ((row.rfc822_message_id !== null && send.rfc822MessageId === row.rfc822_message_id) ||
        (subject !== "" && normalizeSubject(send.subject) === subject)),
  );
  if (matches.length !== 1) {
    return refused(
      "Gmail holds email to this contact that Levyr has no record of. Check Sent; nothing was queued.",
    );
  }

  const [found] = matches;
  const recorded = await recordFoundSend(row.id, {
    gmailMessageId: found.id,
    threadId: found.threadId,
    sentAt: found.sentAt,
    rfc822MessageId: found.rfc822MessageId,
    afterSendPending: context.enrollment.status === "active",
  });
  if (!recorded) return refused("This email changed while being checked.");
  return done(
    "This email had already been sent. It is now recorded and was not resent. Reactivate the contact to continue.",
  );
}

export async function reactivateEnrollment(id: string): Promise<RecoveryResult> {
  const context = await getRecoveryContext(id);
  if (context === null) return refused("This enrollment no longer exists.");
  const { enrollment, messages } = context;
  if (enrollment.status !== "stopped") return refused("Only a stopped contact can be reactivated.");

  const step = nextUnsentStep(context);
  if (step === null) return refused("Every email of this sequence has been sent.");
  const row: RecoveryMessage | null = messages.find((m) => m.step_id === step.id) ?? null;
  if (row?.status === "failed") return refused("Requeue the failed email instead.");

  const evidence = await gatherEvidence(context, row, null);
  if ("outcome" in evidence) return evidence;
  if (evidence.gmail.unrecorded.length > 0) {
    return refused(
      "Gmail holds email to this contact that Levyr has no record of. Check Sent; nothing was queued.",
    );
  }
  const sendMailboxId = row?.mailbox_id ?? context.sequence?.mailbox_id ?? null;
  const blocked = await blockedReason(context, evidence, sendMailboxId);
  if (blocked !== null) return refused(blocked);

  const previous = Math.max(
    0,
    ...messages.filter((m) => m.status === "sent" && m.sent_at).map((m) => Date.parse(m.sent_at!)),
  );
  const desired = previous === 0 ? new Date() : new Date(previous + step.days_after_previous * DAY_MS);
  const scheduledAt = sendTime(context, desired);

  let undo = async () => {};
  if (row?.status === "cancelled") {
    const queued = await requeueRow(row.id, "cancelled", {
      scheduledAt,
      toEmail: evidence.address!,
    });
    if (!queued) return refused("This email changed while being checked.");
    undo = () => unqueueRow(row.id, "cancelled", row.error);
  } else if (row === null) {
    const created = await createNextMessage({
      enrollmentId: enrollment.id,
      stepId: step.id,
      mailboxId: sendMailboxId!,
      toEmail: evidence.address!,
      scheduledAt,
    });
    undo = () => unqueueRow(created.id, "cancelled", "recovery_refused");
  }

  const problem = await reactivate(context, undo);
  return problem ?? done("The contact is active again. The tick sends the next email when it is due.");
}
