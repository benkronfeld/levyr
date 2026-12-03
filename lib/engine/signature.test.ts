import { describe, expect, it } from "vitest";

import {
  appendSignatureHtml,
  hasSignatureContent,
  signatureText,
} from "./signature";

describe("hasSignatureContent", () => {
  it("treats null, blank, and empty editor HTML as no signature", () => {
    expect(hasSignatureContent(null)).toBe(false);
    expect(hasSignatureContent(undefined)).toBe(false);
    expect(hasSignatureContent("")).toBe(false);
    expect(hasSignatureContent("   ")).toBe(false);
    expect(hasSignatureContent("<p></p>")).toBe(false);
  });

  it("accepts text and image signatures", () => {
    expect(hasSignatureContent("<p>Ben</p>")).toBe(true);
    expect(
      hasSignatureContent('<p><img src="https://example.com/sig.png"></p>'),
    ).toBe(true);
  });
});

describe("appendSignatureHtml", () => {
  it("returns the body unchanged when there is no signature", () => {
    expect(appendSignatureHtml("<p>Hi</p>", null)).toBe("<p>Hi</p>");
    expect(appendSignatureHtml("<p>Hi</p>", "<p></p>")).toBe("<p>Hi</p>");
  });

  it("appends the signature inside a separated wrapper", () => {
    expect(appendSignatureHtml("<p>Hi</p>", "<p>Ben</p>")).toBe(
      '<p>Hi</p><div style="margin-top:16px"><p>Ben</p></div>',
    );
  });
});

describe("signatureText", () => {
  it("keeps paragraph breaks", () => {
    expect(signatureText("<p>Ben Kronfeld</p><p>Gatherer</p>")).toBe(
      "Ben Kronfeld\n\nGatherer",
    );
  });

  it("references an image-only signature by URL", () => {
    expect(
      signatureText('<p><img src="https://example.com/sig.png"></p>'),
    ).toBe("[Image: https://example.com/sig.png]");
  });

  it("returns null when there is no signature", () => {
    expect(signatureText(null)).toBeNull();
    expect(signatureText("<p></p>")).toBeNull();
  });
});
