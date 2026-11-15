import { NextResponse } from "next/server";

import { TokenCipherError } from "@/lib/crypto/token-cipher";
import { classifyMessage } from "@/lib/gmail/classify";
import {
  getMessageMetadata,
  getProfile,
  listHistory,
  listRecentMessageIds,
} from "@/lib/gmail/client";
import { GmailApiError, isInvalidGrant } from "@/lib/gmail/errors";
import { isExpiredHistoryError } from "@/lib/gmail/history";
import { matchSpike } from "@/lib/gmail/match";
import type {
  ClassifiedKind,
  GmailMessageMeta,
  GmailMessageRef,
  SpikeCandidate,
} from "@/lib/gmail/types";
import { getMailboxAccess } from "@/lib/spike/access";
import { isSpikeUnlocked, lockedResponse } from "@/lib/spike/guard";
import { mailboxIdSchema } from "@/lib/spike/schema";
import { getMailbox, getMailboxAddressSet, updateHistoryIdIfCurrent } from "@/lib/supabase/mailboxes";
import {
  listSpikeSends,
  recordSpikeBounce,
  recordSpikeReply,
} from "@/lib/supabase/spike-sends";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "cache-control": "no-store" } as const;
const MAX_PAGES = 20;
const MAX_REFS = 500;
const MAX_METADATA = 100;
const SNIPPET_LIMIT = 300;

interface CheckedMessage {
  id: string;
  thread_id: string;
  kind: ClassifiedKind;
  reason: string;
  sender_email: string | null;
  subject: string;
  snippet: string;
  spike_id: string | null;
  to_email: string | null;
}

function headerValue(headers: Record<string, string> | undefined, name: string): string {
  if (!headers) return "";
  const direct = headers[name];
  if (typeof direct === "string") return direct;
  const key = Object.keys(headers).find((candidate) => candidate.toLowerCase() === name);
  return key === undefined ? "" : (headers[key] ?? "");
}

function isSent(ref: { labelIds?: string[] }): boolean {
  return (ref.labelIds ?? []).some((label) => label.toUpperCase() === "SENT");
}

export async function GET(request: Request): Promise<Response> {
  try {
    return await handleCheck(request);
  } catch (error) {
    // Never leak a raw Google/DB message to the browser.
    console.error(
      "GET /api/spike/check failed:",
      error instanceof GmailApiError
        ? `${error.name} status=${error.status} reason=${error.reason ?? "none"}`
        : error instanceof Error
          ? error.name
          : "unknown error",
    );
    return NextResponse.json({ error: "internal_error" }, { status: 500, headers: NO_STORE });
  }
}

async function handleCheck(request: Request): Promise<Response> {
  if (!(await isSpikeUnlocked())) return lockedResponse();

  const url = new URL(request.url);
  const parsed = mailboxIdSchema.safeParse({
    mailbox_id: url.searchParams.get("mailbox_id") ?? "",
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request" }, { status: 400, headers: NO_STORE });
  }

  const mailbox = await getMailbox(parsed.data.mailbox_id);
  if (!mailbox) {
    return NextResponse.json({ error: "mailbox_not_found" }, { status: 404, headers: NO_STORE });
  }
  if (mailbox.status !== "active") {
    return NextResponse.json(
      { error: "mailbox_not_active", status: mailbox.status },
      { status: 409, headers: NO_STORE },
    );
  }

  let access: Awaited<ReturnType<typeof getMailboxAccess>>;
  try {
    access = await getMailboxAccess(mailbox.id);
  } catch (error) {
    if (error instanceof TokenCipherError) {
      return NextResponse.json(
        { error: "token_unreadable", paused: true },
        { status: 409, headers: NO_STORE },
      );
    }
    if (isInvalidGrant(error)) {
      return NextResponse.json(
        { error: "invalid_grant", paused: true },
        { status: 409, headers: NO_STORE },
      );
    }
    throw error;
  }

  const accessToken = access.accessToken;
  const current = access.mailbox;

  const [spikes, mailboxAddresses] = await Promise.all([
    listSpikeSends(undefined, 200),
    getMailboxAddressSet(),
  ]);

  const candidates: SpikeCandidate[] = spikes.map((spike) => ({
    id: spike.id,
    to_email: spike.to_email,
    subject: spike.subject,
    rfc822_message_id: spike.rfc822_message_id,
    thread_id: spike.thread_id,
    created_at: spike.created_at,
  }));

  const ownMessageIds = new Set(
    spikes
      .map((spike) => spike.gmail_message_id)
      .filter((id): id is string => id !== null && id !== ""),
  );
  const knownThreadIds = new Set(
    spikes
      .map((spike) => spike.thread_id)
      .filter((id): id is string => id !== null && id !== ""),
  );

  const messages: CheckedMessage[] = [];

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
    });
  }

  let expired = false;
  let truncated = false;
  let historyId = current.history_id;

  if (current.history_id === null) {
    // First check for this mailbox: establish a cursor without replaying.
    const profile = await getProfile(accessToken);
    await updateHistoryIdIfCurrent(current.id, null, profile.historyId);
    historyId = profile.historyId;
  } else {
    const startHistoryId = current.history_id;
    let latestHistoryId = startHistoryId;
    let refs: GmailMessageRef[] = [];
    let paginationComplete = false;
    let pages = 0;
    let pageToken: string | undefined;

    // Only listHistory inside this try: a 404 from a metadata fetch must never
    // be mistaken for an expired cursor.
    try {
      while (pages < MAX_PAGES && refs.length < MAX_REFS) {
        const page = await listHistory(accessToken, startHistoryId, pageToken);
        pages += 1;
        if (page.historyId) latestHistoryId = page.historyId;
        refs.push(...(page.messages ?? []));
        if (!page.nextPageToken) {
          paginationComplete = true;
          break;
        }
        pageToken = page.nextPageToken;
      }
    } catch (error) {
      if (!isExpiredHistoryError(error)) throw error;

      // The cursor expired: take a fresh one and sweep recent messages instead.
      expired = true;
      refs = [];
      const profile = await getProfile(accessToken);
      await updateHistoryIdIfCurrent(current.id, startHistoryId, profile.historyId);
      historyId = profile.historyId;
      refs = await listRecentMessageIds(
        accessToken,
        "in:anywhere newer_than:2d",
        MAX_METADATA + 1,
      );
      paginationComplete = true;
    }

    const seen = new Set<string>();
    const unique = refs
      .filter((ref) => {
        if (seen.has(ref.id)) return false;
        seen.add(ref.id);
        return true;
      })
      .slice(0, MAX_REFS);

    const toProcess = unique.slice(0, MAX_METADATA);
    // Do not advance the cursor past anything we did not inspect; a later
    // check will pick the remainder up again.
    truncated = !paginationComplete || unique.length > toProcess.length;

    for (const ref of toProcess) {
      if (isSent(ref)) continue;
      if (ownMessageIds.has(ref.id)) continue;

      let meta: GmailMessageMeta;
      try {
        meta = await getMessageMetadata(accessToken, ref.id);
      } catch (error) {
        // A message can disappear between history.list and messages.get.
        if (error instanceof GmailApiError && error.status === 404) continue;
        throw error;
      }
      await processMetadata(meta);
    }

    if (!truncated) {
      await updateHistoryIdIfCurrent(current.id, startHistoryId, latestHistoryId);
      historyId = latestHistoryId;
    }
  }

  return NextResponse.json(
    {
      mailbox_id: current.id,
      checked_at: new Date().toISOString(),
      expired,
      truncated,
      history_id: historyId,
      messages,
    },
    { headers: NO_STORE },
  );
}
