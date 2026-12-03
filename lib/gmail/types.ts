export type MailboxStatus = "active" | "paused" | "disconnected";

/** Mailbox fields safe to hand to the browser. */
export interface MailboxPublic {
  id: string;
  address: string;
  status: MailboxStatus;
  daily_cap: number;
  /** Authored HTML appended to every email sent from this mailbox. */
  signature: string | null;
  history_id: string | null;
  next_send_not_before: string | null;
  token_issued_at: string;
  created_at: string;
}

/** Server-only mailbox row, including the encrypted refresh token. */
export interface Mailbox extends MailboxPublic {
  refresh_token_enc: string;
}

export type SpikeSendStatus = "sending" | "sent" | "failed";

export interface SpikeSend {
  id: string;
  mailbox_id: string;
  to_email: string;
  subject: string;
  rfc822_message_id: string;
  gmail_message_id: string | null;
  thread_id: string | null;
  status: SpikeSendStatus;
  error: string | null;
  reply_detected_at: string | null;
  reply_thread_id: string | null;
  bounce_detected_at: string | null;
  bounce_gmail_message_id: string | null;
  created_at: string;
}

export interface OAuthTokenSet {
  accessToken: string;
  refreshToken?: string;
  /** Epoch milliseconds. */
  expiresAt?: number;
  /** Space-separated scopes granted. */
  scope?: string;
  tokenType?: string;
}

export interface GmailProfile {
  emailAddress: string;
  historyId: string;
  messagesTotal?: number;
  threadsTotal?: number;
}

export interface GmailMessageRef {
  id: string;
  threadId: string;
  labelIds?: string[];
}

/** Header keys are lowercase. */
export interface GmailMessageMeta {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  headers: Record<string, string>;
  /** Gmail's own arrival timestamp, epoch milliseconds as a string. */
  internalDate?: string | null;
}

/** One message inside a thread fetched with `format=metadata`. */
export interface GmailThreadMessage {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  /** Header keys are lowercase. */
  headers: Record<string, string>;
}

/** `threads.get` result used by the send preflight reply re-check. */
export interface GmailThreadMetadata {
  id: string;
  historyId: string | null;
  messages: GmailThreadMessage[];
}

/**
 * One MIME part from a `format=full` thread fetch. `bodyData` is the raw
 * base64url payload; decode it with `lib/gmail/body`.
 */
export interface GmailThreadPayloadPart {
  mimeType: string | null;
  /** Header keys are lowercase. */
  headers: Record<string, string>;
  bodyData: string | null;
  parts: GmailThreadPayloadPart[];
}

/** One message from a `format=full` thread fetch, bodies included. */
export interface GmailThreadFullMessage {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  /** Header keys are lowercase. */
  headers: Record<string, string>;
  payload: GmailThreadPayloadPart | null;
}

/** `threads.get?format=full` result used by the M6 conversation view. */
export interface GmailThreadFull {
  id: string;
  historyId: string | null;
  messages: GmailThreadFullMessage[];
}

/** One `history.list` record; `id` is the mailbox sequence id. */
export interface HistoryRecord {
  id: string | null;
  messages: GmailMessageRef[];
}

export interface HistoryListPage {
  historyId?: string;
  nextPageToken?: string;
  messages: GmailMessageRef[];
  /** Record-preserving view used to advance the cursor safely. */
  records?: HistoryRecord[];
}

export type ClassifiedKind = "own" | "bounce" | "unsubscribe" | "reply" | "ignore";

export interface Classification {
  kind: ClassifiedKind;
  senderEmail: string | null;
  reason: string;
  matchedRule: string;
}

/** Minimal spike-send shape the matcher needs. */
export interface SpikeCandidate {
  id: string;
  to_email: string;
  subject: string;
  rfc822_message_id: string;
  thread_id: string | null;
  created_at: string;
}
