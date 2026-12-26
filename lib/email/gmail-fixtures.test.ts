/**
 * Whole messages compared with Gmail-web-shaped expected source. The fixtures
 * are written from the sources in
 * `Core Documentation/docs/reference/gmail-format.md`, not captured from the
 * owner's mailbox.
 */
import { describe, expect, it, vi } from "vitest";

import { formatDateHeader } from "@/lib/email/encoding";
import { buildQuote } from "@/lib/email/gmail";
import { formatEmailHtml, formatEmailText } from "@/lib/email/html";
import { formatFrom } from "@/lib/email/sender";
import { renderEmail } from "@/lib/engine/render";
import { buildMessage } from "@/lib/gmail/mime";

vi.mock("server-only", () => ({}));

const ZONE = "America/New_York";
const FROM = "Ben Kronfeld <ben@example.com>";
const DATE = new Date("2026-12-22T20:04:05Z");
const lead = { full_name: "Jane Doe", company: "Acme", job_title: null };
const signature = "<p>Ben Kronfeld</p><p>Lehigh University</p>";

const lines = (...value: string[]) => value.join("\r\n");
const boundaryOf = (mime: string) => /boundary="(000000000000[0-9a-f]{16})"/.exec(mime)![1];

/** Joins quoted-printable soft breaks and escapes back into text. */
function unquote(mime: string): string {
  const bytes = mime
    .replace(/=\r\n/g, "")
    .replace(/=([0-9A-F]{2})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
  return Buffer.from(bytes, "latin1").toString("utf8");
}

describe("opener", () => {
  it("matches a short message written in Gmail web, byte for byte", () => {
    const rendered = renderEmail({ subject: "Hi {{first_name}}", bodyHtml: "<p>Hi {{first_name}},</p><p>Best,<br>Ben</p>", lead });
    const { mime } = buildMessage({
      from: formatFrom("Ben Kronfeld", "ben@example.com"),
      to: "jane@acme.com",
      subject: rendered.subject,
      body: rendered.text,
      html: formatEmailHtml(rendered.html),
      rfc822MessageId: "<id@example.com>",
      date: DATE,
      timeZone: ZONE,
    });
    const boundary = boundaryOf(mime);

    expect(mime).toBe(
      lines(
        "MIME-Version: 1.0",
        "Date: Tue, 22 Dec 2026 15:04:05 -0500",
        "Message-ID: <id@example.com>",
        "Subject: Hi Jane",
        `From: ${FROM}`,
        "To: jane@acme.com",
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        "",
        `--${boundary}`,
        'Content-Type: text/plain; charset="UTF-8"',
        "",
        "Hi Jane,",
        "",
        "Best,",
        "Ben",
        `--${boundary}`,
        'Content-Type: text/html; charset="UTF-8"',
        "Content-Transfer-Encoding: quoted-printable",
        "",
        '<div dir=3D"ltr"><div>Hi Jane,</div><div><br></div><div>Best,<br>Ben</div><=',
        "/div>",
        `--${boundary}--`,
        "",
      ),
    );
  });

  it("adds the signature as Gmail's signature block", () => {
    const rendered = renderEmail({ subject: "Hi", bodyHtml: "<div>Hello</div>", lead, signatureHtml: signature });

    expect(formatEmailHtml(rendered.html)).toBe(
      '<div dir="ltr"><div>Hello</div><div><br></div><div dir="ltr" class="gmail_signature" data-smartmail="gmail_signature"><div>Ben Kronfeld</div><div>Lehigh University</div></div></div>',
    );
    expect(rendered.text).toBe("Hello\n\nBen Kronfeld\nLehigh University");
  });
});

describe("follow-up and reply", () => {
  const quote = buildQuote({
    fromName: "Ben Kronfeld",
    fromEmail: "ben@example.com",
    date: DATE,
    timeZone: ZONE,
    html: '<div dir="ltr"><div>Hi Jane,</div><div><br></div><div>Ben</div></div><img src="https://x/p" width="1" height="1" style="display:none">',
    text: null,
  });
  const attribution = "On Tue, Dec 22, 2026 at 3:04\u202fPM Ben Kronfeld";

  it("quotes the earlier message in Gmail's markup, without its pixel", () => {
    expect(formatEmailHtml("<div>Following up.</div>", quote)).toBe(
      '<div dir="ltr"><div>Following up.</div></div><br><div class="gmail_quote gmail_quote_container">' +
        `<div dir="ltr" class="gmail_attr">${attribution} &lt;<a href="mailto:ben@example.com">ben@example.com</a>&gt; wrote:<br></div>` +
        '<blockquote class="gmail_quote" style="margin:0px 0px 0px 0.8ex;border-left:1px solid rgb(204,204,204);padding-left:1ex">' +
        '<div dir="ltr"><div>Hi Jane,</div><div><br></div><div>Ben</div></div></blockquote></div>',
    );
  });

  it("quotes the plain part with > prefixes", () => {
    expect(formatEmailText("<div>Following up.</div>", quote)).toBe(
      `Following up.\n\n${attribution} <ben@example.com> wrote:\n\n> Hi Jane,\n>\n> Ben`,
    );
  });

  it("nests an earlier quote one level deeper", () => {
    const second = buildQuote({
      fromName: null,
      fromEmail: "jane@acme.com",
      date: DATE,
      timeZone: ZONE,
      html: formatEmailHtml("<div>Sure.</div>", quote),
      text: null,
    });

    expect(second.text).toContain("> Sure.\n>\n> On ");
    expect(second.text).toContain("\n>> Hi Jane,");
  });

  it("builds a threaded reply with Gmail's headers and quoted-printable parts", () => {
    const { mime } = buildMessage({
      from: FROM,
      to: ["jane@acme.com"],
      subject: "Re: Hi Jane",
      body: formatEmailText("<div>Following up.</div>", quote),
      html: formatEmailHtml("<div>Following up.</div>", quote),
      inReplyTo: "<a@example.com>",
      references: ["<a@example.com>"],
      date: DATE,
      timeZone: ZONE,
    });

    expect(mime.split("\r\n").slice(0, 3)).toEqual([
      "MIME-Version: 1.0",
      "References: <a@example.com>",
      "In-Reply-To: <a@example.com>",
    ]);
    expect(mime.match(/Content-Transfer-Encoding: quoted-printable/g)).toHaveLength(2);
    expect(mime.split("\r\n").every((line) => line.length <= 200)).toBe(true);
    expect(unquote(mime)).toContain("> Hi Jane,");
    expect(unquote(mime)).toContain("3:04\u202fPM");
  });
});

describe("headers", () => {
  it("quotes or encodes a From name when it must", () => {
    expect(formatFrom(null, "a@b.co")).toBe("a@b.co");
    expect(formatFrom("Kronfeld, Ben", "a@b.co")).toBe('"Kronfeld, Ben" <a@b.co>');
    expect(formatFrom("Zoë", "a@b.co")).toBe("=?UTF-8?B?Wm/Dqw==?= <a@b.co>");
  });

  it("writes the Date header with the zone's offset", () => {
    expect(formatDateHeader(new Date("2026-07-05T01:00:00Z"), ZONE)).toBe("Sat, 4 Jul 2026 21:00:00 -0400");
    expect(formatDateHeader(DATE)).toBe("Tue, 22 Dec 2026 20:04:05 +0000");
  });
});
