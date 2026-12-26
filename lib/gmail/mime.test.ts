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

/** Decodes a part by its declared Content-Transfer-Encoding. */
function decodeBody(encoding: string | undefined, body: string): string {
  if (encoding === "base64") {
    return Buffer.from(body.replace(/\r\n/g, ""), "base64").toString("utf8");
  }
  if (encoding === "quoted-printable") {
    const joined = body.replace(/=\r\n/g, "");
    const bytes = joined.replace(/=([0-9A-F]{2})/g, (_, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
    return Buffer.from(bytes, "latin1").toString("utf8");
  }
  return body;
}

function textOnlyBody(mime: string): string {
  const body = mime.slice(mime.indexOf("\r\n\r\n") + 4).replace(/\r\n$/, "");
  return decodeBody(headerValue(mime, "Content-Transfer-Encoding"), body).replace(/\r\n/g, "\n");
}

function multipartBoundary(mime: string): string {
  const header = headerValue(mime, "Content-Type") ?? "";
  const match = /boundary="([^"]+)"/.exec(header);
  if (match === null) throw new Error("Expected a multipart boundary.");
  return match[1];
}

interface MimePart {
  contentType: string;
  encoding: string | undefined;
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
    const encoding = headerBlock
      .split("\r\n")
      .find((line) => line.startsWith("Content-Transfer-Encoding: "))
      ?.split(": ")[1];
    parts.push({ contentType, encoding, body: partBody });
  }

  return parts;
}

function decodePart(part: MimePart): string {
  return decodeBody(part.encoding, part.body).replace(/\r\n/g, "\n");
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

  it("falls back to levyr.local when there is no domain", () => {
    expect(createMessageId("not-an-address")).toMatch(/@levyr\.local>$/);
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
    expect(headerValue(mime, "Date")).toBe("Sun, 15 Nov 2026 12:34:56 +0000");
    expect(headerValue(mime, "Message-ID")).toMatch(/^<.+@example\.com>$/);
    expect(headerValue(mime, "MIME-Version")).toBe("1.0");
    expect(headerValue(mime, "Content-Type")).toBe(
      'text/plain; charset="UTF-8"',
    );
    expect(headerValue(mime, "Content-Transfer-Encoding")).toBe("quoted-printable");
  });

  it("uses CRLF line endings only and ends with a final CRLF", () => {
    const { mime } = buildMessage(baseInput);
    const withoutCrlf = mime.replace(/\r\n/g, "");

    expect(withoutCrlf).not.toContain("\n");
    expect(withoutCrlf).not.toContain("\r");
    expect(mime.endsWith("\r\n")).toBe(true);
  });

  it("encodes the body so it decodes back to the exact UTF-8 text", () => {
    const body = "Héllo — こんにちは\n\nLine two ✓";
    const { mime } = buildMessage({ ...baseInput, body });

    expect(textOnlyBody(mime)).toBe(body);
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

  it("wraps the encoded body at 76 characters per line", () => {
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
    expect(textOnlyBody(mime)).toBe(body);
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

  it("includes In-Reply-To and folds References one per line", () => {
    const { mime } = buildMessage({
      ...baseInput,
      inReplyTo: "<first@example.com>",
      references: ["<first@example.com>", "<second@example.com>"],
    });

    expect(headerValue(mime, "In-Reply-To")).toBe("<first@example.com>");
    expect(mime).toContain(
      "References: <first@example.com>\r\n <second@example.com>\r\n",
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

  it("uses a Gmail-shaped boundary and one terminator", () => {
    const { mime } = buildMessage({
      ...baseInput,
      text: textBody,
      html: htmlBody,
    });

    expect(headerValue(mime, "Content-Type")).toMatch(
      /^multipart\/alternative; boundary="000000000000[0-9a-f]{16}"$/,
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

  it("wraps each encoded part at 76 characters", () => {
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
    expect(textOnlyBody(mime)).toBe(baseInput.body);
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

describe("long subjects", () => {
  const subjectLines = (subject: string) => {
    const { mime } = buildMessage({ ...baseInput, subject });
    const lines = mime.split("\r\n");
    const start = lines.findIndex((line) => line.startsWith("Subject: "));
    let end = start + 1;
    while (lines[end]?.startsWith(" ")) end += 1;
    return lines.slice(start, end);
  };

  it("folds ASCII at spaces and unfolds to the same text", () => {
    const subject = `${"a quick question about  your team ".repeat(5)}today`;
    const lines = subjectLines(subject);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((line) => line.length <= 76)).toBe(true);
    expect(lines.join("")).toBe(`Subject: ${subject}`);
  });

  it("splits non-ASCII into short words on character boundaries", () => {
    const subject = "R\u00e9union \u{1F600} demain ".repeat(8).trim();
    const words = subjectLines(subject).map((line) => line.replace(/^(Subject:)? /, ""));
    expect(words.length).toBeGreaterThan(1);
    expect(words.every((word) => word.length <= 75)).toBe(true);
    const decoded = words.map((word) =>
      Buffer.from(word.slice("=?UTF-8?B?".length, -2), "base64").toString("utf8"),
    );
    expect(decoded.join("")).toBe(subject);
    expect(decoded.join("")).not.toContain("\uFFFD");
  });
});
