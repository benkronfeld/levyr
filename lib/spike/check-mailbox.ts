import "server-only";

import { TokenCipherError } from "@/lib/crypto/token-cipher";
import { classifyMessage } from "@/lib/gmail/classify";
import {
  getMessageMetadata,
  getProfile,
  listHistory,
  listRecentMessageRefs,
} from "@/lib/gmail/client";
import { GmailApiError, isInvalidGrant } from "@/lib/gmail/errors";
import { isExpiredHistoryError } from "@/lib/gmail/history";
import { sliceHistoryRecords } from "@/lib/gmail/history-slice";
import { matchSpike } from "@/lib/gmail/match";
import type {
  ClassifiedKind,
  GmailMessageMeta,
  GmailMessageRef,
  HistoryRecord,
  SpikeCandidate,
} from "@/lib/gmail/types";
import type { EnrollmentStatus } from "@/lib/leads/status";
import { decidePollAction } from "@/lib/poll/decide";
import { matchEnrollment, PUBLIC_MAIL_DOMAINS } from "@/lib/poll/match";
import { recordMailboxPaused } from "@/lib/health/failures";
import { getMailboxAccess } from "@/lib/spike/access";
import {
  getMailbox,
  getMailboxAddressSet,
  setMailboxStatus,
  updateHistoryIdIfCurrent,
} from "@/lib/supabase/mailboxes";
import {
  applyPollAction,
  endActiveEnrollmentsOnReply,
  getPollContext,
} from "@/lib/supabase/poll";
import { recordSpikeBounce, recordSpikeReply } from "@/lib/supabase/spike-sends";

const MAX_PAGES = 20;
const MAX_REFS = 500;
/** An expired cursor is recovered over the whole reply-match window. */
const SWEEP_DAYS = 60;
const SWEEP_SENDERS_PER_QUERY = 30;
const SNIPPET_LIMIT = 300;

/** Gmail's internalDate (epoch milliseconds as a string) as ISO, or null. */
function internalDateToIso(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const ms = Number(value);
  // toISOString rejects a date outside ±8.64e15 ms; keep a bad API value from
  // throwing and fall back to the column's now() default.
  return Number.isFinite(ms) && ms > 0 && ms <= 8_640_000_000_000_000
    ? new Date(ms).toISOString()
    : null;
}

export interface CheckedMessage {
  id: string;
  thread_id: string;
  kind: ClassifiedKind;
  reason: string;
  sender_email: string | null;
  subject: string;
  snippet: string;
  spike_id: string | null;
  to_email: string | null;
  enrollment_id: string | null;
  event_applied: boolean;
  enrollment_status: EnrollmentStatus | null;
}

export interface CheckMailboxResult {
  mailbox_id: string;
  checked_at: string;
  expired: boolean;
  truncated: boolean;
  history_id: string;
  messages: CheckedMessage[];
  replied: number;
  bounced: number;
  applied: number;
}

export type MailboxCheckErrorCode =
  | "mailbox_not_found"
  | "mailbox_not_active"
  | "token_unreadable"
  | "invalid_grant";

export class MailboxCheckError extends Error {
  readonly code: MailboxCheckErrorCode;
  readonly status: number;
  readonly paused: boolean;

  constructor(code: MailboxCheckErrorCode, options: { status?: number; paused?: boolean } = {}) {
    super(code);
    this.name = "MailboxCheckError";
    this.code = code;
    this.status = options.status ?? 409;
    this.paused = options.paused ?? false;
  }
}

function headerValue(headers: Record<string, string> | undefined, name: string): string {
  if (!headers) return "";
  const direct = headers[name];
  if (typeof direct === "string") return direct;
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  return key === undefined ? "" : (headers[key] ?? "");
}

/**
 * The searches that recover what an expired cursor missed. There is no record
 * of the last successful poll, so they cover the whole window, narrowed to mail
 * that could be a reply or bounce to us.
 */
function sweepQueries(
  recipients: string[],
  knownThreadIds: ReadonlySet<string>,
): { query: string; keep?: (ref: GmailMessageRef) => boolean }[] {
  const after = `after:${Math.floor(Date.now() / 1000) - SWEEP_DAYS * 86_400}`;
  const senders = new Set<string>();
  for (const recipient of recipients) {
    const email = recipient.trim().toLowerCase();
    if (!/^[^\s"(){}]+@[^\s"(){}]+$/.test(email)) continue;
    const domain = email.slice(email.lastIndexOf("@") + 1);
    senders.add(PUBLIC_MAIL_DOMAINS.has(domain) ? email : domain);
  }

  const list = [...senders];
  const queries: ReturnType<typeof sweepQueries> = [
    // The listing carries thread ids, so other mail costs no metadata read.
    { query: `in:anywhere -from:me ${after}`, keep: (ref) => knownThreadIds.has(ref.threadId) },
    { query: `in:anywhere from:(mailer-daemon OR postmaster) ${after}` },
  ];
  for (let from = 0; from < list.length; from += SWEEP_SENDERS_PER_QUERY) {
    const group = list.slice(from, from + SWEEP_SENDERS_PER_QUERY).join(" OR ");
    queries.push({ query: `in:anywhere -from:me from:(${group}) ${after}` });
  }
  return queries;
}

function isSent(ref: { labelIds?: string[] }): boolean {
  return (ref.labelIds ?? []).some((label) => label.toUpperCase() === "SENT");
}

/**
 * One mailbox poll: `history.list` from the stored cursor, classify new mail,
 * match replies/bounces to spike sends and sequence enrollments, persist the
 * evidence (spike timestamps, events, enrollment status,
 * cancellations), and advance the cursor to the last history record fully
 * inspected.
 *
 * Shared by the manual `/api/spike/check` route and the automatic
 * `/api/cron/poll` job. The M0 spike matching is preserved until the day-8
 * sign-off.
 */
export async function checkMailbox(
  mailboxId: string,
  options: { maxMessages?: number } = {},
): Promise<CheckMailboxResult> {
  try {
    return await runCheck(mailboxId, options);
  } catch (error) {
    // Access can be revoked after the token was issued.
    if (!(error instanceof GmailApiError && isInvalidGrant(error))) throw error;
    try {
      await setMailboxStatus(mailboxId, "paused");
    } catch {
      // Best effort: the auth error is the one worth surfacing.
    }
    await recordMailboxPaused(mailboxId);
    throw new MailboxCheckError("invalid_grant", { paused: true });
  }
}

async function runCheck(
  mailboxId: string,
  options: { maxMessages?: number },
): Promise<CheckMailboxResult> {
  const maxMessages = options.maxMessages ?? 100;

  const mailbox = await getMailbox(mailboxId);
  if (!mailbox) {
    throw new MailboxCheckError("mailbox_not_found", { status: 404 });
  }
  if (mailbox.status !== "active") {
    throw new MailboxCheckError("mailbox_not_active", { status: 409 });
  }

  let access: Awaited<ReturnType<typeof getMailboxAccess>>;
  try {
    access = await getMailboxAccess(mailbox.id);
  } catch (error) {
    if (error instanceof TokenCipherError) {
      throw new MailboxCheckError("token_unreadable", { paused: true });
    }
    if (isInvalidGrant(error)) {
      throw new MailboxCheckError("invalid_grant", { paused: true });
    }
    throw error;
  }

  const accessToken = access.accessToken;
  const current = access.mailbox;

  const [context, mailboxAddresses] = await Promise.all([
    getPollContext(mailbox.id),
    getMailboxAddressSet(),
  ]);

  const candidates: SpikeCandidate[] = context.spikeCandidates;
  const enrollmentCandidates = context.candidates;
  const ownMessageIds = context.ownMessageIds;
  const knownThreadIds = context.knownThreadIds;
  // Statuses changed earlier in this run take precedence over the start-of-run
  // snapshot, so a later signal cannot regress an enrollment (e.g. a stop
  // followed by a reply in the same slice must stay `stopped`).
  const statusOverrides = new Map<string, EnrollmentStatus>();

  const messages: CheckedMessage[] = [];
  const seen = new Set<string>();

  async function processMetadata(meta: GmailMessageMeta): Promise<void> {
    if (isSent(meta)) return;
    if (ownMessageIds.has(meta.id)) return;

    const classification = classifyMessage({
      message: meta,
      ownMessageIds,
      mailboxAddresses,
      knownThreadIds,
    });

    let spikeId: string | null = null;
    let toEmail: string | null = null;

    if (classification.kind === "reply" || classification.kind === "bounce") {
      const spike = matchSpike(
        {
          threadId: meta.threadId ?? null,
          kind: classification.kind,
          headers: meta.headers ?? {},
          snippet: meta.snippet ?? "",
        },
        candidates,
      );

      if (spike) {
        spikeId = spike.id;
        toEmail = spike.to_email;
        if (classification.kind === "reply") {
          await recordSpikeReply(spike.id, { threadId: meta.threadId });
        } else {
          await recordSpikeBounce(spike.id, { gmailMessageId: meta.id });
        }
      }
    }

    // M4: apply the signal to enrollments, events, and the
    // remaining queue. Metadata is already fetched, so this adds no Gmail calls.
    let enrollmentId: string | null = null;
    let eventApplied = false;
    let enrollmentStatus: EnrollmentStatus | null = null;

    if (
      classification.kind === "reply" ||
      classification.kind === "bounce"
    ) {
      // The reply's arrival time, not the poll's detection time, so opening
      // a thread after the reply arrived marks it read.
      const occurredAt = internalDateToIso(meta.internalDate);
      // A message cannot answer a send made after it arrived.
      const latestSend = occurredAt === null ? null : Date.parse(occurredAt) + 60_000;

      const matched = matchEnrollment(
        {
          kind: classification.kind,
          senderEmail: classification.senderEmail,
          threadId: meta.threadId ?? null,
          headers: meta.headers ?? {},
          snippet: meta.snippet ?? "",
          subject: headerValue(meta.headers, "subject"),
        },
        latestSend === null
          ? enrollmentCandidates
          : enrollmentCandidates.filter(
              (candidate) => !(Date.parse(candidate.sentAt) > latestSend),
            ),
      );

      const action = decidePollAction({
        kind: classification.kind,
        matched,
        currentStatus: matched
          ? (statusOverrides.get(matched.enrollmentId) ??
            matched.enrollmentStatus)
          : null,
      });

      const applied = await applyPollAction(action, matched, {
        sourceMessageId: meta.id,
        snippet: meta.snippet ?? "",
        occurredAt,
      });

      if (matched !== null && action.enrollment !== null) {
        statusOverrides.set(matched.enrollmentId, action.enrollment);
      }

      if (classification.kind === "reply") {
        const ended = await endActiveEnrollmentsOnReply(
          [matched?.leadEmail, classification.senderEmail],
          occurredAt,
        );
        for (const id of ended) statusOverrides.set(id, "replied");
      }

      enrollmentId = matched?.enrollmentId ?? null;
      eventApplied = applied.eventInserted;
      enrollmentStatus = applied.enrollmentStatus;
    }

    messages.push({
      id: meta.id,
      thread_id: meta.threadId,
      kind: classification.kind,
      reason: classification.reason,
      sender_email: classification.senderEmail,
      subject: headerValue(meta.headers, "subject"),
      snippet: (meta.snippet ?? "").slice(0, SNIPPET_LIMIT),
      spike_id: spikeId,
      to_email: toEmail,
      enrollment_id: enrollmentId,
      event_applied: eventApplied,
      enrollment_status: enrollmentStatus,
    });
  }

  async function processRef(ref: GmailMessageRef): Promise<void> {
    if (seen.has(ref.id)) return;
    seen.add(ref.id);

    if (isSent(ref)) return;
    if (ownMessageIds.has(ref.id)) return;

    let meta: GmailMessageMeta;
    try {
      meta = await getMessageMetadata(accessToken, ref.id);
    } catch (error) {
      // A message can disappear between history.list and messages.get.
      if (error instanceof GmailApiError && error.status === 404) return;
      throw error;
    }

    await processMetadata(meta);
  }

  async function processRefs(refs: Iterable<GmailMessageRef>): Promise<void> {
    for (const ref of refs) {
      await processRef(ref);
    }
  }

  let expired = false;
  let truncated = false;
  let historyId: string | null = current.history_id;

  if (current.history_id === null) {
    // First check for this mailbox: establish a cursor without replaying.
    const profile = await getProfile(accessToken);
    await updateHistoryIdIfCurrent(current.id, null, profile.historyId);
    historyId = profile.historyId;
  } else {
    const startHistoryId = current.history_id;
    let latestHistoryId = startHistoryId;
    const records: HistoryRecord[] = [];
    let paginationComplete = false;
    let pages = 0;
    let refCount = 0;
    let pageToken: string | undefined;

    // Only listHistory inside this try: a 404 from a metadata fetch must never
    // be mistaken for an expired cursor.
    try {
      while (pages < MAX_PAGES && refCount < MAX_REFS) {
        const page = await listHistory(accessToken, startHistoryId, pageToken);
        pages += 1;
        if (page.historyId) latestHistoryId = page.historyId;

        const pageRecords =
          page.records && page.records.length > 0
            ? page.records
            : [{ id: null, messages: page.messages }];
        records.push(...pageRecords);
        refCount += page.messages.length;

        if (!page.nextPageToken) {
          paginationComplete = true;
          break;
        }
        pageToken = page.nextPageToken;
      }
    } catch (error) {
      if (!isExpiredHistoryError(error)) throw error;

      // The cursor expired: take a fresh one and sweep for what was missed.
      // The cursor is persisted only after the sweep completes, so a failed or
      // truncated sweep leaves the old cursor in place for the next poll.
      expired = true;
      const profile = await getProfile(accessToken);
      const queries = sweepQueries(
        [
          ...enrollmentCandidates.map((candidate) => candidate.leadEmail),
          ...candidates.map((spike) => spike.to_email),
        ],
        knownThreadIds,
      );
      let sweepComplete = true;

      for (const { query, keep } of queries) {
        let sweepPages = 0;
        let sweepToken: string | undefined;
        do {
          const page = await listRecentMessageRefs(accessToken, query, 500, sweepToken);
          sweepPages += 1;
          await processRefs(keep ? page.messages.filter(keep) : page.messages);
          sweepToken = page.nextPageToken;
        } while (sweepToken && sweepPages < MAX_PAGES);
        if (sweepToken) sweepComplete = false;
      }

      truncated = !sweepComplete;
      if (!truncated) {
        historyId = await persistCursor(
          current.id,
          startHistoryId,
          profile.historyId,
        );
      } else {
        // Leave the expired cursor so the next poll retries the sweep.
        historyId = startHistoryId;
      }
    }

    if (!expired) {
      if (records.length === 0) {
        // No added messages in range. Advance only when the listing completed;
        // otherwise leave the cursor for the next poll.
        if (paginationComplete) {
          historyId = await persistCursor(
            current.id,
            startHistoryId,
            latestHistoryId,
          );
        } else {
          truncated = true;
        }
      } else {
        const slice = sliceHistoryRecords(records, maxMessages);
        for (const record of slice.records) {
          await processRefs(record.messages);
        }

        truncated = slice.truncated || !paginationComplete;

        const next =
          slice.nextHistoryId ??
          (!slice.truncated && paginationComplete ? latestHistoryId : null);

        if (next !== null) {
          historyId = await persistCursor(current.id, startHistoryId, next);
        } else {
          // No record id to advance to; retry this range on the next poll.
          truncated = true;
          historyId = startHistoryId;
        }
      }
    }
  }

  if (historyId === null) {
    // Defensive: no branch above should leave the cursor unset.
    const profile = await getProfile(accessToken);
    historyId = profile.historyId;
    await updateHistoryIdIfCurrent(current.id, null, historyId);
  }

  const replied = messages.filter(
    (message) => message.kind === "reply" && message.event_applied,
  ).length;
  const bounced = messages.filter(
    (message) => message.kind === "bounce" && message.event_applied,
  ).length;
  const applied = messages.filter((message) => message.event_applied).length;

  return {
    mailbox_id: current.id,
    checked_at: new Date().toISOString(),
    expired,
    truncated,
    history_id: historyId,
    messages,
    replied,
    bounced,
    applied,
  };
}

/**
 * Compare-and-swap the history cursor. When another poll advanced it first,
 * return the value actually stored so the response never reports a cursor the
 * database does not hold.
 */
async function persistCursor(
  mailboxId: string,
  expected: string,
  next: string,
): Promise<string> {
  const updated = await updateHistoryIdIfCurrent(mailboxId, expected, next);
  if (updated) return next;

  const fresh = await getMailbox(mailboxId);
  if (!fresh || fresh.history_id === null) {
    throw new Error("History cursor was advanced by another poll but is unreadable");
  }
  return fresh.history_id;
}
