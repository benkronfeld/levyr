import { randomUUID } from "node:crypto";

const CRLF = "\r\n";
const BASE64_LINE_WIDTH = 76;

export interface BuildMessageInput {
  from: string;
  to: string;
  subject: string;
  /** Plain-text body. Unchanged text-only path when `html` is absent. */
  body: string;
  /** Optional plain-text part for the multipart message; defaults to `body`. */
  text?: string;
  /** Optional HTML part. When present, emits multipart/alternative. */
  html?: string;
  rfc822MessageId?: string;
  inReplyTo?: string;
  references?: string[];
  date?: Date;
}

/** Reject CR/LF so user-supplied values cannot inject extra headers. */
function assertNoLineBreaks(field: string, value: string): void {
  if (/[\r\n]/.test(value)) {
    throw new Error(
      `Invalid ${field} header: line breaks are not allowed (possible header injection).`,
    );
  }
}

export function createMessageId(fromAddress: string): string {
  const at = fromAddress.lastIndexOf("@");
  let domain = at === -1 ? "" : fromAddress.slice(at + 1).trim();
  // Drop trailing display-name remnants ("example.com>") and anything unsafe.
  domain = domain.replace(/[>\s].*$/, "").replace(/[^A-Za-z0-9.-]/g, "");

  if (!domain) {
    domain = "gatherer.local";
  }

  return `<${randomUUID()}@${domain}>`;
}

export function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

function encodeSubject(subject: string): string {
  // Printable ASCII can be sent verbatim; anything else becomes an RFC 2047
  // encoded word so the subject survives Gmail and other clients intact.
  if (/^[\x20-\x7E]*$/.test(subject)) {
    return subject;
  }
  return `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
}

function wrapBase64(value: string): string {
  const lines: string[] = [];
  for (let index = 0; index < value.length; index += BASE64_LINE_WIDTH) {
    lines.push(value.slice(index, index + BASE64_LINE_WIDTH));
  }
  return lines.join(CRLF);
}

export function buildMessage(input: BuildMessageInput): {
  mime: string;
  raw: string;
  rfc822MessageId: string;
} {
  const { from, to, subject, body } = input;

  assertNoLineBreaks("From", from);
  assertNoLineBreaks("To", to);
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

  const headers = [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodeSubject(subject)}`,
    `Date: ${date.toUTCString()}`,
    `Message-ID: ${rfc822MessageId}`,
  ];

  if (input.inReplyTo) {
    headers.push(`In-Reply-To: ${input.inReplyTo}`);
  }
  if (references.length > 0) {
    headers.push(`References: ${references.join(" ")}`);
  }

  let mime: string;

  if (typeof input.html === "string" && input.html !== "") {
    // multipart/alternative: the client picks text/html when it can and falls
    // back to text/plain otherwise. Part order is text then HTML.
    const boundary = `gatherer-${randomUUID()}`;
    headers.push(
      "MIME-Version: 1.0",
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
    );

    const plain = input.text ?? body;
    const parts = [
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      wrapBase64(Buffer.from(plain, "utf8").toString("base64")),
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      wrapBase64(Buffer.from(input.html, "utf8").toString("base64")),
      `--${boundary}--`,
      "",
    ].join(CRLF);

    mime = `${headers.join(CRLF)}${CRLF}${CRLF}${parts}`;
  } else {
    // Existing text-only path, unchanged.
    headers.push(
      "MIME-Version: 1.0",
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
    );

    const encodedBody = wrapBase64(
      Buffer.from(body, "utf8").toString("base64"),
    );
    mime = `${headers.join(CRLF)}${CRLF}${CRLF}${encodedBody}${CRLF}`;
  }

  return {
    mime,
    raw: toBase64Url(mime),
    rfc822MessageId,
  };
}
