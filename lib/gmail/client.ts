import { GmailApiError } from "./errors";
import type {
  GmailMessageMeta,
  GmailMessageRef,
  GmailProfile,
  GmailThreadFull,
  GmailThreadFullMessage,
  GmailThreadMessage,
  GmailThreadMetadata,
  GmailThreadPayloadPart,
  HistoryListPage,
  HistoryRecord,
} from "./types";

const GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";
const REQUEST_TIMEOUT_MS = 15_000;

/** Headers fetched for every message the spike inspects. */
export const GMAIL_METADATA_HEADERS: readonly string[] = [
  "From",
  "To",
  "Cc",
  "Reply-To",
  "Subject",
  "Message-ID",
  "In-Reply-To",
  "References",
  "Auto-Submitted",
  "Content-Type",
  "X-Failed-Recipients",
  "Date",
];

interface RawMessage {
  id?: unknown;
  threadId?: unknown;
  labelIds?: unknown;
}

interface RawAddedMessage {
  message?: RawMessage;
}

interface RawHistoryEntry {
  id?: unknown;
  messagesAdded?: RawAddedMessage[];
}

interface RawHistoryResponse {
  historyId?: unknown;
  nextPageToken?: unknown;
  history?: RawHistoryEntry[];
}

interface RawHeader {
  name?: unknown;
  value?: unknown;
}

interface RawMessageResource extends RawMessage {
  snippet?: unknown;
  internalDate?: unknown;
  payload?: { headers?: RawHeader[] };
}

interface RawMessageList {
  messages?: RawMessage[];
  nextPageToken?: unknown;
}

interface RawThreadResource {
  id?: unknown;
  historyId?: unknown;
  messages?: RawMessageResource[];
}

interface RawPayloadPart {
  mimeType?: unknown;
  headers?: unknown;
  body?: unknown;
  parts?: unknown;
}

interface RawFullMessageResource {
  id?: unknown;
  threadId?: unknown;
  labelIds?: unknown;
  snippet?: unknown;
  payload?: RawPayloadPart;
}

interface RawFullThreadResource {
  id?: unknown;
  historyId?: unknown;
  messages?: RawFullMessageResource[];
}

interface ParsedError {
  message: string;
  reason: string | null;
  authError: boolean;
}

function asString(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number") return String(value);
  return null;
}

function asStringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strings = value.filter((item): item is string => typeof item === "string");
  return strings;
}

/** Flattens Gmail's header list into a lowercase-keyed map. */
function parseHeaders(rawHeaders: RawHeader[] | undefined): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const header of rawHeaders ?? []) {
    if (typeof header.name !== "string") continue;
    headers[header.name.toLowerCase()] =
      typeof header.value === "string" ? header.value : "";
  }
  return headers;
}

function parseErrorBody(
  body: unknown,
  rawText: string,
  status: number,
): ParsedError {
  let reason: string | null = null;
  let message = "";

  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    const error = record.error;

    if (typeof error === "string") {
      reason = error;
      if (typeof record.error_description === "string") {
        message = record.error_description;
      }
    } else if (error && typeof error === "object") {
      const errorObject = error as Record<string, unknown>;
      if (typeof errorObject.message === "string") {
        message = errorObject.message;
      }
      if (typeof errorObject.status === "string") {
        reason = errorObject.status;
      }
      const details = errorObject.errors;
      if (Array.isArray(details) && details.length > 0) {
        const first = details[0] as Record<string, unknown> | null;
        if (first && typeof first === "object") {
          if (typeof first.reason === "string") reason = first.reason;
          if (!message && typeof first.message === "string") {
            message = first.message;
          }
        }
      }
    }
  }

  if (!message) {
    message = rawText.slice(0, 300).trim() || `request failed with status ${status}`;
  }

  const detail = `${reason ?? ""} ${message}`;
  const authError =
    reason === "authError" ||
    ((status === 401 || status === 403) &&
      /invalid_grant|invalid_credentials/i.test(detail));

  return {
    message: `Gmail API error ${status}: ${message}`,
    reason,
    authError,
  };
}

async function requestJson<T>(
  accessToken: string,
  path: string,
  init: RequestInit = {},
  options: { retry?: boolean } = {},
): Promise<T> {
  const url = `${GMAIL_API_BASE}${path}`;
  const allowRetry = options.retry ?? true;
  let attempt = 0;

  for (;;) {
    let response: Response;
    try {
      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${accessToken}`);
      headers.set("Accept", "application/json");

      response = await fetch(url, {
        ...init,
        headers,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch {
      if (allowRetry && attempt < 1) {
        attempt += 1;
        continue;
      }
      throw new GmailApiError("Gmail API request failed: network error", {
        retryable: true,
      });
    }

    const text = await response.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = null;
      }
    }

    if (!response.ok) {
      const parsed = parseErrorBody(body, text, response.status);
      const error = new GmailApiError(parsed.message, {
        status: response.status,
        reason: parsed.reason,
        retryable: response.status === 429 || response.status >= 500,
        authError: parsed.authError,
      });

      if (allowRetry && error.retryable && attempt < 1) {
        attempt += 1;
        continue;
      }
      throw error;
    }

    if (body === null || typeof body !== "object") {
      throw new GmailApiError(
        "Gmail API returned an invalid JSON response.",
        { status: response.status },
      );
    }

    return body as T;
  }
}

export async function getProfile(accessToken: string): Promise<GmailProfile> {
  const body = await requestJson<{
    emailAddress?: unknown;
    historyId?: unknown;
    messagesTotal?: unknown;
    threadsTotal?: unknown;
  }>(accessToken, "/profile");

  const emailAddress = asString(body.emailAddress);
  const historyId = asString(body.historyId);
  if (!emailAddress || !historyId) {
    throw new GmailApiError(
      "Gmail profile response is missing emailAddress or historyId.",
      { status: 200 },
    );
  }

  const profile: GmailProfile = { emailAddress, historyId };
  if (typeof body.messagesTotal === "number") {
    profile.messagesTotal = body.messagesTotal;
  }
  if (typeof body.threadsTotal === "number") {
    profile.threadsTotal = body.threadsTotal;
  }
  return profile;
}

const senderNames = new Map<string, string | null>();
const NAMED_FROM = /^\s*"?([^"<]*?)"?\s*<([^<>]+)>\s*$/;

/**
 * The display name Gmail web puts in `From` for this address: the send-as
 * setting, else the name on a recent sent message (the setting is blank when
 * Gmail uses the Google account's name). Null when neither has one.
 */
export async function getSenderName(
  accessToken: string,
  address: string,
): Promise<string | null> {
  const key = address.toLowerCase();
  const cached = senderNames.get(key);
  if (cached !== undefined) return cached;

  const settings = await requestJson<{
    sendAs?: { sendAsEmail?: unknown; displayName?: unknown }[];
  }>(accessToken, "/settings/sendAs");
  const entry = settings.sendAs?.find(
    (item) => asString(item.sendAsEmail)?.toLowerCase() === key,
  );
  let name = asString(entry?.displayName)?.trim() || null;

  if (name === null) {
    const refs = await listRecentMessageIds(accessToken, `in:sent from:${key}`, 50);
    for (const ref of refs) {
      const from = (await getMessageMetadata(accessToken, ref.id)).headers.from;
      const match = NAMED_FROM.exec(from ?? "");
      if (match !== null && match[2].toLowerCase() === key && match[1].trim() !== "") {
        name = match[1].trim();
        break;
      }
    }
  }

  // A miss is looked up again: a later message may carry the name.
  if (name !== null) senderNames.set(key, name);
  return name;
}

/**
 * Sends one already-encoded MIME message. `threadId` is included in the body
 * when supplied so the message lands in an existing thread (M6 replies); M4
 * sequence sends leave it unset.
 */
export async function sendMessage(
  accessToken: string,
  rawBase64Url: string,
  options: { threadId?: string } = {},
): Promise<{ id: string; threadId: string; labelIds?: string[] }> {
  const payload: { raw: string; threadId?: string } = { raw: rawBase64Url };
  if (options.threadId !== undefined && options.threadId !== "") {
    payload.threadId = options.threadId;
  }

  const body = await requestJson<{
    id?: unknown;
    threadId?: unknown;
    labelIds?: unknown;
  }>(
    accessToken,
    "/messages/send",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    // Sending is not idempotent: never retry automatically. A lost response
    // must be reconciled against Gmail Sent using the RFC 822 Message-ID.
    { retry: false },
  );

  const id = asString(body.id);
  const threadId = asString(body.threadId);
  if (!id || !threadId) {
    throw new GmailApiError(
      "Gmail send response is missing id or threadId.",
      { status: 200 },
    );
  }

  const labelIds = asStringArray(body.labelIds);
  return labelIds ? { id, threadId, labelIds } : { id, threadId };
}

/**
 * Reconciliation for an ambiguous send: Gmail indexes `rfc822msgid:` searches,
 * so this finds a message that may have been accepted even though the send
 * response was lost. Never used to justify an automatic resend.
 */
export async function findMessageByRfc822Id(
  accessToken: string,
  rfc822MessageId: string,
): Promise<GmailMessageRef | null> {
  const id = rfc822MessageId.replace(/[<>]/g, "").trim();
  if (id === "") return null;

  const refs = await listRecentMessageIds(accessToken, `rfc822msgid:${id}`, 5);
  return refs[0] ?? null;
}

export async function listHistory(
  accessToken: string,
  startHistoryId: string,
  pageToken?: string,
): Promise<HistoryListPage> {
  const params = new URLSearchParams({
    startHistoryId,
    historyTypes: "messageAdded",
    maxResults: "100",
  });
  if (pageToken) {
    params.set("pageToken", pageToken);
  }

  const body = await requestJson<RawHistoryResponse>(
    accessToken,
    `/history?${params.toString()}`,
  );

  const messages: GmailMessageRef[] = [];
  const records: HistoryRecord[] = [];
  const seen = new Set<string>();

  for (const entry of body.history ?? []) {
    const recordId = asString(entry.id);
    const recordMessages: GmailMessageRef[] = [];

    for (const added of entry.messagesAdded ?? []) {
      const message = added.message;
      if (!message) continue;

      const id = asString(message.id);
      const threadId = asString(message.threadId);
      if (!id || !threadId) continue;

      const ref: GmailMessageRef = { id, threadId };
      const labelIds = asStringArray(message.labelIds);
      if (labelIds) ref.labelIds = labelIds;

      recordMessages.push(ref);
      if (!seen.has(id)) {
        seen.add(id);
        messages.push(ref);
      }
    }

    records.push({ id: recordId, messages: recordMessages });
  }

  const page: HistoryListPage = { messages, records };
  const historyId = asString(body.historyId);
  if (historyId !== null) page.historyId = historyId;
  if (typeof body.nextPageToken === "string") {
    page.nextPageToken = body.nextPageToken;
  }
  return page;
}

export async function getMessageMetadata(
  accessToken: string,
  id: string,
): Promise<GmailMessageMeta> {
  const params = new URLSearchParams({ format: "metadata" });
  for (const header of GMAIL_METADATA_HEADERS) {
    params.append("metadataHeaders", header);
  }

  const body = await requestJson<RawMessageResource>(
    accessToken,
    `/messages/${encodeURIComponent(id)}?${params.toString()}`,
  );

  const messageId = asString(body.id);
  const threadId = asString(body.threadId);
  if (!messageId || !threadId) {
    throw new GmailApiError(
      "Gmail message response is missing id or threadId.",
      { status: 200 },
    );
  }

  return {
    id: messageId,
    threadId,
    labelIds: asStringArray(body.labelIds) ?? [],
    snippet: typeof body.snippet === "string" ? body.snippet : "",
    headers: parseHeaders(body.payload?.headers),
    internalDate: asString(body.internalDate),
  };
}

/**
 * Fetches every message in a thread with metadata headers only. The send
 * preflight uses it to re-check the thread of the previous step for a reply or
 * bounce before sending the next one.
 */
export async function getThreadMetadata(
  accessToken: string,
  threadId: string,
): Promise<GmailThreadMetadata> {
  const params = new URLSearchParams({ format: "metadata" });
  for (const header of GMAIL_METADATA_HEADERS) {
    params.append("metadataHeaders", header);
  }

  const body = await requestJson<RawThreadResource>(
    accessToken,
    `/threads/${encodeURIComponent(threadId)}?${params.toString()}`,
  );

  const messages: GmailThreadMessage[] = [];
  for (const raw of body.messages ?? []) {
    const id = asString(raw.id);
    const messageThreadId = asString(raw.threadId);
    if (!id || !messageThreadId) continue;

    messages.push({
      id,
      threadId: messageThreadId,
      labelIds: asStringArray(raw.labelIds) ?? [],
      snippet: typeof raw.snippet === "string" ? raw.snippet : "",
      headers: parseHeaders(raw.payload?.headers),
    });
  }

  return {
    id: asString(body.id) ?? threadId,
    historyId: asString(body.historyId),
    messages,
  };
}

/** Parses a header list only when it really is a list of objects. */
function parseHeaderRecord(value: unknown): Record<string, string> {
  if (!Array.isArray(value)) return {};
  const headers = value.filter(
    (item): item is RawHeader => !!item && typeof item === "object",
  );
  return parseHeaders(headers);
}

function parsePayloadPart(
  raw: RawPayloadPart | null | undefined,
): GmailThreadPayloadPart | null {
  if (!raw || typeof raw !== "object") return null;

  const parts: GmailThreadPayloadPart[] = [];
  if (Array.isArray(raw.parts)) {
    for (const child of raw.parts) {
      const parsed = parsePayloadPart(child);
      if (parsed) parts.push(parsed);
    }
  }

  const body = raw.body;
  const bodyData =
    body && typeof body === "object" && "data" in body
      ? asString((body as { data?: unknown }).data)
      : null;

  return {
    mimeType: asString(raw.mimeType),
    headers: parseHeaderRecord(raw.headers),
    bodyData,
    parts,
  };
}

/**
 * Fetches every message in a thread with full bodies (`format=full`). Used by
 * the M6 Inbox conversation view; `getThreadMetadata` stays the lighter call
 * for the send preflight.
 *
 * `format=full` inlines `body.data` only for text/HTML parts; an attachment
 * part carries `body.attachmentId` and `body.size` instead, so a thread with a
 * large PDF/image does not download its bytes here. `extractBodies` walks only
 * the text parts.
 */
export async function getThread(
  accessToken: string,
  threadId: string,
): Promise<GmailThreadFull> {
  const body = await requestJson<RawFullThreadResource>(
    accessToken,
    `/threads/${encodeURIComponent(threadId)}?format=full`,
  );

  const messages: GmailThreadFullMessage[] = [];
  for (const raw of Array.isArray(body.messages) ? body.messages : []) {
    if (!raw || typeof raw !== "object") continue;

    const id = asString(raw.id);
    const messageThreadId = asString(raw.threadId);
    if (!id || !messageThreadId) continue;

    messages.push({
      id,
      threadId: messageThreadId,
      labelIds: asStringArray(raw.labelIds) ?? [],
      snippet: typeof raw.snippet === "string" ? raw.snippet : "",
      headers: parseHeaderRecord(raw.payload?.headers),
      payload: parsePayloadPart(raw.payload),
    });
  }

  return {
    id: asString(body.id) ?? threadId,
    historyId: asString(body.historyId),
    messages,
  };
}

export async function listRecentMessageRefs(
  accessToken: string,
  query: string,
  maxResults?: number,
  pageToken?: string,
): Promise<{ messages: GmailMessageRef[]; nextPageToken?: string }> {
  const params = new URLSearchParams({
    q: query,
    maxResults: String(maxResults ?? 50),
  });
  if (pageToken) {
    params.set("pageToken", pageToken);
  }

  const body = await requestJson<RawMessageList>(
    accessToken,
    `/messages?${params.toString()}`,
  );

  const messages: GmailMessageRef[] = [];
  for (const message of body.messages ?? []) {
    const id = asString(message.id);
    const threadId = asString(message.threadId);
    if (!id || !threadId) continue;

    const ref: GmailMessageRef = { id, threadId };
    const labelIds = asStringArray(message.labelIds);
    if (labelIds) ref.labelIds = labelIds;
    messages.push(ref);
  }

  const result: { messages: GmailMessageRef[]; nextPageToken?: string } = {
    messages,
  };
  if (typeof body.nextPageToken === "string") {
    result.nextPageToken = body.nextPageToken;
  }
  return result;
}

export async function listRecentMessageIds(
  accessToken: string,
  query: string,
  maxResults?: number,
): Promise<GmailMessageRef[]> {
  const page = await listRecentMessageRefs(accessToken, query, maxResults);
  return page.messages;
}
