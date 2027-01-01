/**
 * Client-safe shapes for the M6 Inbox. No server-only imports so the same
 * types can back the server pages, the route handlers, and the client
 * workspace.
 */

import type { ReplyOptions } from "@/lib/inbox/recipients";

/** One inbound conversation, as listed in the Inbox. */
export interface InboxReplyRow {
  /** `events.id` of the thread's latest reply, the row key. */
  id: string;
  /** ISO timestamp of the thread's latest reply. */
  occurredAt: string;
  /** Gmail thread the reply landed in; required to open the conversation. */
  threadId: string;
  /** The sent sequence message that was replied to. */
  messageId: string;
  enrollmentId: string;
  sequenceId: string;
  sequenceName: string;
  /** Null once the lead has been deleted. */
  senderName: string | null;
  /** The lead's email, falling back to the message recipient. */
  senderEmail: string;
  /** True until the owner opens the conversation (see `inbox_reads`). */
  unread: boolean;
  /** When the owner last replied in this thread from the Inbox, if ever. */
  lastSentAt?: string;
}

/** A sequence offered by the Inbox/Engagement filter. */
export interface InboxSequenceOption {
  id: string;
  name: string;
}

/** One message inside a conversation thread. */
export interface ThreadMessageView {
  id: string;
  /** Display form, for example `Jordan Lee <jordan@acme.com>`. */
  from: string;
  fromEmail: string | null;
  to: string;
  /** Raw Cc header, when the message had one. */
  cc?: string;
  subject: string;
  /** ISO timestamp. */
  date: string;
  text: string | null;
  html: string | null;
  /** True when the message came from one of the connected mailboxes. */
  isOwn: boolean;
}

/** Who the reply will go to. */
export interface ThreadRecipient {
  name: string | null;
  email: string;
}

/** A full conversation, fetched live from Gmail. */
export interface ThreadView {
  threadId: string;
  subject: string;
  /** The connected mailbox address that owns this thread. */
  mailboxAddress: string;
  recipient: ThreadRecipient | null;
  /** Reply, Reply all, and each person who can be replied to alone. */
  replyOptions?: ReplyOptions | null;
  messages: ThreadMessageView[];
}
