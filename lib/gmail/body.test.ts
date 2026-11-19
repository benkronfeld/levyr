import { describe, expect, it } from "vitest";

import type { GmailThreadPayloadPart } from "./types";
import { decodeBase64Url, extractBodies } from "./body";

function encode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64url");
}

function partWithData(
  mimeType: string | null,
  bodyData: string | null,
  parts: GmailThreadPayloadPart[] = [],
): GmailThreadPayloadPart {
  return { mimeType, headers: {}, bodyData, parts };
}

function part(
  mimeType: string | null,
  body: string | null,
  parts: GmailThreadPayloadPart[] = [],
): GmailThreadPayloadPart {
  return partWithData(mimeType, body === null ? null : encode(body), parts);
}

describe("decodeBase64Url", () => {
  it("decodes URL-safe base64 without padding", () => {
    expect(decodeBase64Url("Pj4-")).toBe(">>>");
    expect(decodeBase64Url("Pz8_")).toBe("???");
  });

  it("decodes standard base64 with padding", () => {
    expect(decodeBase64Url("aGVsbG8=")).toBe("hello");
  });

  it("decodes standard base64 without padding", () => {
    expect(decodeBase64Url("aGVsbG8")).toBe("hello");
  });

  it("returns an empty string for empty input", () => {
    expect(decodeBase64Url("")).toBe("");
  });

  it("round-trips UTF-8 text", () => {
    const value = "Héllo — ünïcode ✓";
    expect(decodeBase64Url(encode(value))).toBe(value);
  });

  it("does not throw on malformed input", () => {
    expect(() => decodeBase64Url("@@@not valid base64@@@")).not.toThrow();
    expect(decodeBase64Url("@@@not valid base64@@@")).toBeTypeOf("string");
  });
});

describe("extractBodies", () => {
  it("extracts a plain-text single part", () => {
    const result = extractBodies(part("text/plain", "Hello there"));

    expect(result).toEqual({ html: null, text: "Hello there" });
  });

  it("extracts an HTML single part", () => {
    const result = extractBodies(part("text/html", "<p>Hello</p>"));

    expect(result).toEqual({ html: "<p>Hello</p>", text: null });
  });

  it("returns both parts of multipart/alternative", () => {
    const payload = part("multipart/alternative", null, [
      part("text/plain", "Hi Jane"),
      part("text/html", "<p>Hi <strong>Jane</strong></p>"),
    ]);

    const result = extractBodies(payload);

    expect(result.text).toBe("Hi Jane");
    expect(result.html).toBe("<p>Hi <strong>Jane</strong></p>");
  });

  it("recurses into multipart/mixed holding a nested alternative", () => {
    const payload = part("multipart/mixed", null, [
      part("multipart/alternative", null, [
        part("text/plain", "Plain body"),
        part("text/html", "<p>HTML body</p>"),
      ]),
      part("application/pdf", null),
    ]);

    expect(extractBodies(payload)).toEqual({
      html: "<p>HTML body</p>",
      text: "Plain body",
    });
  });

  it("recurses through multipart/related wrappers", () => {
    const payload = part("multipart/related", null, [
      part("multipart/alternative", null, [
        part("text/plain", "Text fallback"),
        part("text/html", "<p>Rich</p>"),
      ]),
    ]);

    expect(extractBodies(payload)).toEqual({
      html: "<p>Rich</p>",
      text: "Text fallback",
    });
  });

  it("leaves html null when only plain text exists", () => {
    const payload = part("multipart/alternative", null, [
      part("text/plain", "Only text"),
    ]);

    expect(extractBodies(payload)).toEqual({ html: null, text: "Only text" });
  });

  it("leaves text null when only HTML exists", () => {
    const payload = part("multipart/alternative", null, [
      part("text/html", "<p>Only HTML</p>"),
    ]);

    expect(extractBodies(payload)).toEqual({
      html: "<p>Only HTML</p>",
      text: null,
    });
  });

  it("walks past a part with a null body to its children", () => {
    const payload = part("multipart/alternative", null, [
      partWithData("text/plain", null, [part("text/plain", "Nested text")]),
    ]);

    expect(extractBodies(payload)).toEqual({ html: null, text: "Nested text" });
  });

  it("returns nulls for a null payload", () => {
    expect(extractBodies(null)).toEqual({ html: null, text: null });
  });

  it("ignores non-text parts", () => {
    const payload = part("multipart/mixed", null, [
      part("message/rfc822", "From: someone@example.com\n\nNested message"),
      part("application/pdf", "not really a pdf"),
      part("image/png", "binary"),
    ]);

    expect(extractBodies(payload)).toEqual({ html: null, text: null });
  });

  it("ignores an empty body", () => {
    const payload = part("text/plain", "");

    expect(extractBodies(payload)).toEqual({ html: null, text: null });
  });

  it("ignores a whitespace-only body", () => {
    const payload = part("text/plain", "   \r\n\r\n  ");

    expect(extractBodies(payload)).toEqual({ html: null, text: null });
  });

  it("keeps the first of multiple HTML and plain parts", () => {
    const payload = part("multipart/mixed", null, [
      part("text/plain", "first text"),
      part("text/plain", "second text"),
      part("text/html", "<p>first html</p>"),
      part("text/html", "<p>second html</p>"),
    ]);

    expect(extractBodies(payload)).toEqual({
      html: "<p>first html</p>",
      text: "first text",
    });
  });

  it("checks a part's own mime type before recursing into its children", () => {
    const payload = partWithData("multipart/alternative", encode("ignored"), [
      part("text/plain", "Real text"),
    ]);

    expect(extractBodies(payload)).toEqual({ html: null, text: "Real text" });
  });

  it("recognizes mime types carrying a charset parameter", () => {
    const payload = part("multipart/alternative", null, [
      part("text/plain; charset=UTF-8", "charset text"),
      part("TEXT/HTML; charset=UTF-8", "<p>charset html</p>"),
    ]);

    expect(extractBodies(payload)).toEqual({
      html: "<p>charset html</p>",
      text: "charset text",
    });
  });

  it("normalizes CRLF line endings to LF", () => {
    const payload = part("text/plain", "Line one\r\nLine two");

    expect(extractBodies(payload).text).toBe("Line one\nLine two");
  });

  it("normalizes CRLF in HTML too", () => {
    const payload = part("text/html", "<p>one</p>\r\n<p>two</p>");

    expect(extractBodies(payload).html).toBe("<p>one</p>\n<p>two</p>");
  });

  it("trims trailing whitespace-only lines but preserves internal formatting", () => {
    const payload = part("text/plain", "  Indented\r\n\r\nLine two\r\n\r\n \r\n");

    expect(extractBodies(payload).text).toBe("  Indented\n\nLine two");
  });
});
