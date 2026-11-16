import { describe, expect, it } from "vitest";

import {
  buildMessage,
  createMessageId,
  toBase64Url,
  type BuildMessageInput,
} from "./mime";

const FIXED_DATE = new Date("2026-11-15T12:34:56Z");

const baseInput: BuildMessageInput = {
  from: "ben@example.com",
  to: "jane@example.com",
  subject: "Coffee next week?",
  body: "Hi Jane,\n\nWant to grab coffee next week?\n\n— Ben",
  date: FIXED_DATE,
};

function headerValue(mime: string, name: string): string | undefined {
  const prefix = `${name}: `;
  return mime
    .split("\r\n")
    .find((line) => line.startsWith(prefix))
    ?.slice(prefix.length);
}

function encodedWordBody(value: string): string | null {
  const match = /^=\?UTF-8\?B\?(.+)\?=$/i.exec(value);
  return match ? Buffer.from(match[1], "base64").toString("utf8") : null;
}

function messageBody(mime: string): string {
  const separator = mime.indexOf("\r\n\r\n");
  return mime.slice(separator + 4).replace(/\r\n/g, "");
}

function multipartBoundary(mime: string): string {
  const header = headerValue(mime, "Content-Type") ?? "";
  const match = /boundary="([^"]+)"/.exec(header);
  if (match === null) throw new Error("Expected a multipart boundary.");
  return match[1];
}

interface MimePart {
  contentType: string;
  body: string;
}

function multipartParts(mime: string): MimePart[] {
  const boundary = multipartBoundary(mime);
  const body = mime.slice(mime.indexOf("\r\n\r\n") + 4);
  const chunks = body.split(`--${boundary}`);
  const parts: MimePart[] = [];

  for (const chunk of chunks.slice(1, -1)) {
    const trimmed = chunk.replace(/^\r\n/, "").replace(/\r\n$/, "");
    const separator = trimmed.indexOf("\r\n\r\n");
    const headerBlock = trimmed.slice(0, separator);
    const partBody = trimmed.slice(separator + 4);
    const contentTypeLine = headerBlock
      .split("\r\n")
      .find((line) => line.toLowerCase().startsWith("content-type:"));
    const contentType =
      contentTypeLine === undefined
        ? ""
        : contentTypeLine.slice(contentTypeLine.indexOf(":") + 1).trim();
    parts.push({ contentType, body: partBody });
  }

  return parts;
}

function decodePart(part: MimePart): string {
  return Buffer.from(part.body.replace(/\r\n/g, ""), "base64").toString("utf8");
}

describe("createMessageId", () => {
  it("builds an angle-bracketed UUID at the sender domain", () => {
    const id = createMessageId("ben@example.com");

    expect(id).toMatch(
      /^<[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@example\.com>$/i,
    );
  });

  it("extracts the domain from a display-name address", () => {
    expect(createMessageId("Ben Kronfeld <ben@lehigh.edu>")).toMatch(
      /@lehigh\.edu>$/,
    );
  });

  it("falls back to gatherer.local when there is no domain", () => {
    expect(createMessageId("not-an-address")).toMatch(/@gatherer\.local>$/);
  });
});

describe("toBase64Url", () => {
  it("produces URL-safe base64 without padding", () => {
    const encoded = toBase64Url("hello??>>");

    expect(encoded).not.toMatch(/[+/=]/);
    expect(Buffer.from(encoded, "base64url").toString("utf8")).toBe("hello??>>");
  });
});

describe("buildMessage", () => {
  it("includes the required headers", () => {
    const { mime } = buildMessage(baseInput);

    expect(headerValue(mime, "From")).toBe("ben@example.com");
    expect(headerValue(mime, "To")).toBe("jane@example.com");
    expect(headerValue(mime, "Subject")).toBe("Coffee next week?");
    expect(headerValue(mime, "Date")).toBe(FIXED_DATE.toUTCString());
    expect(headerValue(mime, "Message-ID")).toMatch(/^<.+@example\.com>$/);
    expect(headerValue(mime, "MIME-Version")).toBe("1.0");
    expect(headerValue(mime, "Content-Type")).toBe(
      'text/plain; charset="UTF-8"',
    );
    expect(headerValue(mime, "Content-Transfer-Encoding")).toBe("base64");
  });

  it("uses CRLF line endings only and ends with a final CRLF", () => {
    const { mime } = buildMessage(baseInput);
    const withoutCrlf = mime.replace(/\r\n/g, "");

    expect(withoutCrlf).not.toContain("\n");
    expect(withoutCrlf).not.toContain("\r");
    expect(mime.endsWith("\r\n")).toBe(true);
  });

  it("base64-encodes the body so it decodes back to the exact UTF-8 text", () => {
    const body = "Héllo — こんにちは\n\nLine two ✓";
    const { mime } = buildMessage({ ...baseInput, body });

    const decoded = Buffer.from(messageBody(mime), "base64").toString("utf8");
    expect(decoded).toBe(body);
  });

  it("encodes a non-ASCII subject as an RFC 2047 encoded word", () => {
    const subject = "Réunion demain — café";
    const { mime } = buildMessage({ ...baseInput, subject });

    const header = headerValue(mime, "Subject");
    expect(header).toMatch(/^=\?UTF-8\?B\?.+\?=$/);
    expect(encodedWordBody(header as string)).toBe(subject);
  });

  it("leaves an ASCII subject unchanged", () => {
    const { mime } = buildMessage({ ...baseInput, subject: "Plain subject" });

    expect(headerValue(mime, "Subject")).toBe("Plain subject");
  });

  it("wraps the base64 body at 76 characters per line", () => {
    const body = "x".repeat(300) + "é".repeat(30);
    const { mime } = buildMessage({ ...baseInput, body });

    const lines = mime
      .slice(mime.indexOf("\r\n\r\n") + 4)
      .replace(/\r\n$/, "")
      .split("\r\n");

    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(76);
    }
    expect(Buffer.from(lines.join(""), "base64").toString("utf8")).toBe(body);
  });

  it("returns raw as base64url of the MIME message", () => {
    const { mime, raw } = buildMessage(baseInput);

    expect(raw).not.toMatch(/[+/=]/);
    expect(Buffer.from(raw, "base64url").toString("utf8")).toBe(mime);
  });

  it("uses a supplied Message-ID verbatim", () => {
    const messageId = "<custom-id@example.com>";
    const { mime, rfc822MessageId } = buildMessage({
      ...baseInput,
      rfc822MessageId: messageId,
    });

    expect(rfc822MessageId).toBe(messageId);
    expect(headerValue(mime, "Message-ID")).toBe(messageId);
  });

  it("includes In-Reply-To and space-joined References when supplied", () => {
    const { mime } = buildMessage({
      ...baseInput,
      inReplyTo: "<first@example.com>",
      references: ["<first@example.com>", "<second@example.com>"],
    });

    expect(headerValue(mime, "In-Reply-To")).toBe("<first@example.com>");
    expect(headerValue(mime, "References")).toBe(
      "<first@example.com> <second@example.com>",
    );
  });

  it("omits In-Reply-To and References when not supplied", () => {
    const { mime } = buildMessage(baseInput);

    expect(headerValue(mime, "In-Reply-To")).toBeUndefined();
    expect(headerValue(mime, "References")).toBeUndefined();
  });

  describe("header injection", () => {
    it("rejects line breaks in the subject", () => {
      expect(() =>
        buildMessage({ ...baseInput, subject: "Hi\r\nBcc: evil@example.com" }),
      ).toThrow(/Subject/i);
    });

    it("rejects line breaks in To", () => {
      expect(() =>
        buildMessage({ ...baseInput, to: "jane@example.com\nBcc: evil@example.com" }),
      ).toThrow(/To/i);
    });

    it("rejects line breaks in From", () => {
      expect(() =>
        buildMessage({ ...baseInput, from: "ben@example.com\r\nX-Evil: 1" }),
      ).toThrow(/From/i);
    });

    it("rejects line breaks in a supplied Message-ID", () => {
      expect(() =>
        buildMessage({
          ...baseInput,
          rfc822MessageId: "<id@example.com>\r\nX-Evil: 1",
        }),
      ).toThrow(/Message-ID/i);
    });

    it("rejects line breaks in In-Reply-To", () => {
      expect(() =>
        buildMessage({ ...baseInput, inReplyTo: "<id@example.com>\nX-Evil: 1" }),
      ).toThrow(/In-Reply-To/i);
    });

    it("rejects line breaks in any References token", () => {
      expect(() =>
        buildMessage({
          ...baseInput,
          references: ["<ok@example.com>", "<bad@example.com>\r\nX-Evil: 1"],
        }),
      ).toThrow(/References/i);
    });
  });
});

describe("buildMessage multipart/alternative", () => {
  const textBody = "Hi Jane & Ben";
  const htmlBody = "<p>Hi <strong>Jane</strong> &amp; Ben</p>";

  it("uses a gatherer-prefixed boundary and one terminator", () => {
    const { mime } = buildMessage({
      ...baseInput,
      text: textBody,
      html: htmlBody,
    });

    expect(headerValue(mime, "Content-Type")).toMatch(
      /^multipart\/alternative; boundary="gatherer-[0-9a-f-]{36}"$/i,
    );

    const boundary = multipartBoundary(mime);
    expect(mime.split(`--${boundary}--`)).toHaveLength(2);
    expect(mime.endsWith(`--${boundary}--\r\n`)).toBe(true);
    expect(mime.endsWith("\r\n")).toBe(true);
  });

  it("emits text/plain then text/html parts that decode exactly", () => {
    const { mime } = buildMessage({
      ...baseInput,
      text: textBody,
      html: htmlBody,
    });

    const parts = multipartParts(mime);
    expect(parts).toHaveLength(2);
    expect(parts[0]?.contentType).toBe('text/plain; charset="UTF-8"');
    expect(parts[1]?.contentType).toBe('text/html; charset="UTF-8"');
    expect(decodePart(parts[0] as MimePart)).toBe(textBody);
    expect(decodePart(parts[1] as MimePart)).toBe(htmlBody);
  });

  it("defaults the plain part to body when text is omitted", () => {
    const { mime } = buildMessage({ ...baseInput, html: htmlBody });
    const parts = multipartParts(mime);

    expect(decodePart(parts[0] as MimePart)).toBe(baseInput.body);
  });

  it("wraps each base64 part at 76 characters", () => {
    const long = "x".repeat(300) + "é".repeat(20);
    const { mime } = buildMessage({
      ...baseInput,
      text: long,
      html: `<p>${long}</p>`,
    });

    for (const part of multipartParts(mime)) {
      for (const line of part.body.split("\r\n")) {
        expect(line.length).toBeLessThanOrEqual(76);
      }
    }
  });

  it("keeps the existing text-only path when html is absent", () => {
    const { mime } = buildMessage({ ...baseInput, text: "ignored" });

    expect(headerValue(mime, "Content-Type")).toBe(
      'text/plain; charset="UTF-8"',
    );
    expect(mime).not.toContain("multipart/alternative");
    expect(Buffer.from(messageBody(mime), "base64").toString("utf8")).toBe(
      baseInput.body,
    );
  });

  it("keeps the RFC 2047 subject and injection checks", () => {
    const subject = "Réunion demain — café";
    const { mime } = buildMessage({
      ...baseInput,
      subject,
      text: textBody,
      html: htmlBody,
    });

    const header = headerValue(mime, "Subject");
    expect(header).toMatch(/^=\?UTF-8\?B\?.+\?=$/);
    expect(encodedWordBody(header as string)).toBe(subject);

    expect(() =>
      buildMessage({
        ...baseInput,
        subject: "Hi\r\nBcc: evil@example.com",
        text: textBody,
        html: htmlBody,
      }),
    ).toThrow(/Subject/i);
  });

  it("returns raw as base64url of the multipart MIME", () => {
    const { mime, raw } = buildMessage({
      ...baseInput,
      text: textBody,
      html: htmlBody,
    });

    expect(Buffer.from(raw, "base64url").toString("utf8")).toBe(mime);
  });
});
