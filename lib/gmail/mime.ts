import { randomUUID } from "node:crypto";

import { formatDateHeader, gmailBoundary, textPart } from "@/lib/email/encoding";

const CRLF = "\r\n";

export interface BuildMessageInput {
  from: string;
  /** One address, or several. */
  to: string | string[];
  cc?: string[];
  subject: string;
  /** Plain-text body. A text-only message when `html` is absent. */
  body: string;
  /** Optional plain-text part for the multipart message; defaults to `body`. */
  text?: string;
  /** Optional HTML part. When present, emits multipart/alternative. */
  html?: string;
  rfc822MessageId?: string;
  inReplyTo?: string;
  references?: string[];
  date?: Date;
  /** The zone the `Date` header is written in; UTC when absent. */
  timeZone?: string;
}

/** Reject CR/LF so user-supplied values cannot inject extra headers. */
function assertNoLineBreaks(field: string, value: string): void {
  if (/[\r\n]/.test(value)) {
    throw new Error(
      `Invalid ${field} header: line breaks are not allowed (possible header injection).`,
    );
  }
}

/** One address header value, folded so a long list stays within line limits. */
function addressHeader(field: string, value: string | string[]): string {
  if (typeof value === "string") {
    assertNoLineBreaks(field, value);
    return value;
  }
  for (const address of value) {
    assertNoLineBreaks(field, address);
    // A comma would turn one validated recipient into two.
    if (address.includes(",")) {
      throw new Error(`Invalid ${field} header: one address per entry.`);
    }
  }
  return value.join(`,${CRLF} `);
}

export function createMessageId(fromAddress: string): string {
  const at = fromAddress.lastIndexOf("@");
  let domain = at === -1 ? "" : fromAddress.slice(at + 1).trim();
  // Drop trailing display-name remnants ("example.com>") and anything unsafe.
  domain = domain.replace(/[>\s].*$/, "").replace(/[^A-Za-z0-9.-]/g, "");

  if (!domain) {
    domain = "levyr.local";
  }

  return `<${randomUUID()}@${domain}>`;
}

export function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

/** Longest RFC 2047 encoded word, and the column a header is folded at. */
const ENCODED_WORD_MAX = 75;
const LINE_MAX = 76;
/** Base64 of 45 bytes is 60 characters; with `=?UTF-8?B?` and `?=` that is 72. */
const WORD_BYTES = 45;

function encodedWord(text: string): string {
  return `=?UTF-8?B?${Buffer.from(text, "utf8").toString("base64")}?=`;
}

/** The `Subject` value, folded the way Gmail folds a long one. */
function encodeSubject(subject: string): string {
  // Anything but printable ASCII becomes RFC 2047 encoded words so the subject
  // survives Gmail and other clients intact.
  if (!/^[\x20-\x7E]*$/.test(subject)) {
    const whole = encodedWord(subject);
    if (whole.length <= ENCODED_WORD_MAX) return whole;

    const words: string[] = [];
    let chunk = "";
    // Iterating a string yields whole characters, never half a surrogate pair.
    for (const char of subject) {
      if (Buffer.byteLength(chunk + char, "utf8") > WORD_BYTES) {
        words.push(encodedWord(chunk));
        chunk = "";
      }
      chunk += char;
    }
    words.push(encodedWord(chunk));
    return words.join(`${CRLF} `);
  }

  // Each token keeps its leading spaces, so unfolding restores the subject.
  let folded = "";
  let column = "Subject: ".length;
  for (const token of subject.match(/ *[^ ]+| +$/g) ?? []) {
    if (folded !== "" && token.trim() !== "" && column + token.length > LINE_MAX) {
      folded += CRLF;
      column = 0;
    }
    folded += token;
    column += token.length;
  }
  return folded;
}

export function buildMessage(input: BuildMessageInput): {
  mime: string;
  raw: string;
  rfc822MessageId: string;
} {
  const { from, subject, body } = input;

  assertNoLineBreaks("From", from);
  const to = addressHeader("To", input.to);
  const cc = addressHeader("Cc", input.cc ?? []);
  assertNoLineBreaks("Subject", subject);

  const rfc822MessageId = input.rfc822MessageId ?? createMessageId(from);
  assertNoLineBreaks("Message-ID", rfc822MessageId);

  if (input.inReplyTo !== undefined) {
    assertNoLineBreaks("In-Reply-To", input.inReplyTo);
  }

  const references = input.references ?? [];
  for (const reference of references) {
    assertNoLineBreaks("References", reference);
  }

  const date = input.date ?? new Date();

  // Header order follows messages sent from Gmail web, where a new message and
  // a reply differ.
  const fromLine = `From: ${from}`;
  const dateLine = `Date: ${formatDateHeader(date, input.timeZone)}`;
  const idLine = `Message-ID: ${rfc822MessageId}`;
  const subjectLine = `Subject: ${encodeSubject(subject)}`;
  const threadLines = [
    ...(references.length > 0 ? [`References: ${references.join(`${CRLF} `)}`] : []),
    ...(input.inReplyTo ? [`In-Reply-To: ${input.inReplyTo}`] : []),
  ];
  const headers = [
    "MIME-Version: 1.0",
    ...(threadLines.length > 0
      ? [...threadLines, fromLine, dateLine, idLine, subjectLine]
      : [dateLine, idLine, subjectLine, fromLine]),
    `To: ${to}`,
    ...(cc === "" ? [] : [`Cc: ${cc}`]),
  ];

  let mime: string;

  if (typeof input.html === "string" && input.html !== "") {
    // multipart/alternative: the client picks text/html when it can and falls
    // back to text/plain otherwise. Part order is text then HTML.
    const boundary = gmailBoundary();
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);

    const parts = [
      `--${boundary}`,
      ...textPart("plain", input.text ?? body),
      `--${boundary}`,
      ...textPart("html", input.html),
      `--${boundary}--`,
      "",
    ].join(CRLF);

    mime = `${headers.join(CRLF)}${CRLF}${CRLF}${parts}`;
  } else {
    const [contentType, ...rest] = textPart("plain", body);
    const encoded = rest.pop() as string;
    headers.push(contentType, ...rest.filter((value) => value !== ""));
    mime = `${headers.join(CRLF)}${CRLF}${CRLF}${encoded}${CRLF}`;
  }

  return {
    mime,
    raw: toBase64Url(mime),
    rfc822MessageId,
  };
}
