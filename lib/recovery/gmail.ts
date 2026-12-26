import "server-only";

import { classifyMessage } from "@/lib/gmail/classify";
import {
  findMessageByRfc822Id,
  getMessageMetadata,
  getThreadMetadata,
  listRecentMessageRefs,
} from "@/lib/gmail/client";
import type { GmailMessageMeta, GmailMessageRef } from "@/lib/gmail/types";
import { getMailboxAccess } from "@/lib/spike/access";

/** More results than this is not something to reason about; refuse instead. */
const MAX_RESULTS = 50;

export interface UnrecordedSend {
  mailboxId: string;
  id: string;
  threadId: string;
  subject: string;
  sentAt: string;
  rfc822MessageId: string | null;
}

export interface GmailEvidence {
  /** Mail from us to the address that Levyr has no record of. */
  unrecorded: UnrecordedSend[];
  heard: "reply" | "bounce" | null;
}

export interface GmailSearch {
  mailboxIds: readonly string[];
  addresses: readonly string[];
  since: Date;
  knownGmailIds: ReadonlySet<string>;
  threads: readonly { mailboxId: string; threadId: string }[];
  /** The Message-ID of a send being looked for, or null. */
  rfc822MessageId: string | null;
}

/** Decodes the UTF-8 encoded words our own subjects use. */
function decodeSubject(value: string): string {
  return value
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?utf-8\?b\?([^?]*)\?=/gi, (_, data: string) =>
      Buffer.from(data, "base64").toString("utf8"),
    )
    .trim();
}

function labelled(message: { labelIds?: string[] }, label: string): boolean {
  return (message.labelIds ?? []).includes(label);
}

/** Every result of a search. Throws when there are too many to check. */
async function search(token: string, query: string): Promise<GmailMessageRef[]> {
  const page = await listRecentMessageRefs(token, query, MAX_RESULTS);
  if (page.nextPageToken) throw new Error("gmail_search_truncated");
  return page.messages;
}

/**
 * Reads Gmail for anything that would make queueing another email unsafe: an
 * unrecorded send, a reply, or a bounce. Throws on any failed or partial read,
 * so a problem is never taken to mean "nothing there".
 */
export async function inspectGmail(input: GmailSearch): Promise<GmailEvidence> {
  const unrecorded = new Map<string, UnrecordedSend>();
  let heard: GmailEvidence["heard"] = null;
  const after = `after:${Math.floor(input.since.getTime() / 1000)}`;

  for (const mailboxId of input.mailboxIds) {
    const { accessToken, mailbox } = await getMailboxAccess(mailboxId);
    const own = new Set([mailbox.address.toLowerCase()]);

    const addSend = (meta: GmailMessageMeta) => {
      if (labelled(meta, "DRAFT") || input.knownGmailIds.has(meta.id)) return;
      const ms = Number(meta.internalDate);
      unrecorded.set(meta.id, {
        mailboxId,
        id: meta.id,
        threadId: meta.threadId,
        subject: decodeSubject(meta.headers.subject ?? ""),
        sentAt: new Date(Number.isFinite(ms) && ms > 0 ? ms : Date.now()).toISOString(),
        rfc822MessageId: meta.headers["message-id"]?.trim() || null,
      });
    };

    const note = (meta: GmailMessageMeta, fromLead: boolean) => {
      if (labelled(meta, "DRAFT")) return;
      const { kind, matchedRule } = classifyMessage({
        message: meta,
        ownMessageIds: new Set(input.knownGmailIds),
        mailboxAddresses: own,
        knownThreadIds: new Set(input.threads.map((thread) => thread.threadId)),
      });
      if (kind === "bounce") heard = "bounce";
      // Anything the lead wrote counts, except an automatic reply.
      else if (kind === "reply" || (fromLead && kind === "ignore" && matchedRule === "ignore")) {
        heard ??= "reply";
      }
    };

    if (input.rfc822MessageId !== null) {
      const hit = await findMessageByRfc822Id(accessToken, input.rfc822MessageId);
      if (hit !== null) addSend(await getMessageMetadata(accessToken, hit.id));
    }

    for (const address of input.addresses) {
      const sent = await search(accessToken, `in:anywhere from:me to:${address} ${after}`);
      for (const ref of sent) {
        if (input.knownGmailIds.has(ref.id)) continue;
        addSend(await getMessageMetadata(accessToken, ref.id));
      }

      for (const ref of await search(accessToken, `in:anywhere from:${address} ${after}`)) {
        note(await getMessageMetadata(accessToken, ref.id), true);
      }

      const bounces = await search(
        accessToken,
        `in:anywhere from:(mailer-daemon OR postmaster) "${address}" ${after}`,
      );
      if (bounces.length > 0) heard = "bounce";
    }

    for (const thread of input.threads) {
      if (thread.mailboxId !== mailboxId) continue;
      const read = await getThreadMetadata(accessToken, thread.threadId);
      for (const meta of read.messages) note(meta, false);
    }
  }

  return { unrecorded: [...unrecorded.values()], heard };
}
