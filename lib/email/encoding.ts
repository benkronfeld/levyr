/**
 * Transfer encoding, date, and boundary as Gmail writes them.
 */

import { randomBytes } from "node:crypto";

const CRLF = "\r\n";
const WIDTH = 76;

function quotedPrintableLine(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  const out: string[] = [];
  let current = "";
  bytes.forEach((byte, index) => {
    const printable = byte >= 33 && byte <= 126 && byte !== 61;
    // Space and tab are literal except at the end of a line.
    const space = (byte === 32 || byte === 9) && index < bytes.length - 1;
    const token =
      printable || space
        ? String.fromCharCode(byte)
        : `=${byte.toString(16).toUpperCase().padStart(2, "0")}`;
    // 76 columns including the soft break's "=".
    if (current.length + token.length > WIDTH - 1) {
      out.push(`${current}=`);
      current = "";
    }
    current += token;
  });
  out.push(current);
  return out.join(CRLF);
}

/**
 * One text part: no encoding header when it is short-lined ASCII,
 * quoted-printable otherwise, base64 only when that is smaller (mostly
 * non-Latin text).
 */
export function encodeTextPart(text: string): {
  encoding: "quoted-printable" | "base64" | null;
  body: string;
} {
  const lines = text.split(/\r\n|\r|\n/);
  if (lines.every((line) => line.length <= WIDTH && /^[\t\x20-\x7E]*$/.test(line))) {
    return { encoding: null, body: lines.join(CRLF) };
  }

  const quoted = lines.map(quotedPrintableLine).join(CRLF);
  const base64 = Buffer.from(lines.join(CRLF), "utf8").toString("base64");
  const wrapped = base64.match(/.{1,76}/g)?.join(CRLF) ?? "";
  return wrapped.length < quoted.length
    ? { encoding: "base64", body: wrapped }
    : { encoding: "quoted-printable", body: quoted };
}

/** A part's headers, a blank line, and its encoded body. */
export function textPart(type: "plain" | "html", text: string): string[] {
  const { encoding, body } = encodeTextPart(text);
  return [
    `Content-Type: text/${type}; charset="UTF-8"`,
    ...(encoding === null ? [] : [`Content-Transfer-Encoding: ${encoding}`]),
    "",
    body,
  ];
}

export function gmailBoundary(): string {
  return `000000000000${randomBytes(8).toString("hex")}`;
}

/** `Thu, 5 Nov 2026 15:07:01 -0500` in the sender's time zone. */
export function formatDateHeader(date: Date, timeZone = "UTC"): string {
  const format = (zone: string) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
      timeZoneName: "longOffset",
    }).formatToParts(date);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = format(timeZone);
  } catch {
    parts = format("UTC");
  }
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  const offset = part("timeZoneName").replace(/^GMT/, "").replace(":", "") || "+0000";
  return `${part("weekday")}, ${part("day")} ${part("month")} ${part("year")} ${part("hour")}:${part("minute")}:${part("second")} ${offset}`;
}
