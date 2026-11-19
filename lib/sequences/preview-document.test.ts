import { describe, expect, it } from "vitest";

import { buildPreviewDocument, FALLBACK_FONT_FAMILY } from "./preview-document";

describe("buildPreviewDocument", () => {
  it("uses the resolved app font stack", () => {
    const doc = buildPreviewDocument("<p>Hello</p>", {
      fontFamily: "__Inter_abc, ui-sans-serif",
    });

    expect(doc).toContain("body{font-family:__Inter_abc, ui-sans-serif}");
  });

  it("falls back to a sans-serif stack instead of the iframe's serif default", () => {
    const doc = buildPreviewDocument("<p>Hello</p>");

    expect(doc).toContain(`font-family:${FALLBACK_FONT_FAMILY}`);
    expect(FALLBACK_FONT_FAMILY).toContain("sans-serif");
  });

  it("includes collected @font-face rules when present", () => {
    const doc = buildPreviewDocument("<p>Hello</p>", {
      fontFamily: "Inter",
      fontFaces: '@font-face{font-family:Inter;src:url("/font.woff2")}',
    });

    expect(doc).toContain('@font-face{font-family:Inter;src:url("/font.woff2")}');
  });

  it("keeps the rendered HTML as the document body", () => {
    const doc = buildPreviewDocument("<p>Hi <strong>there</strong></p>");

    expect(doc).toContain("<body><p>Hi <strong>there</strong></p></body>");
    expect(doc.startsWith("<!doctype html>")).toBe(true);
  });
});
