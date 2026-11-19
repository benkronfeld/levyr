import { describe, expect, it } from "vitest";

import { replyHtmlToText } from "./reply-text";

describe("replyHtmlToText", () => {
  it("keeps paragraph breaks", () => {
    expect(
      replyHtmlToText("<p>Hi <strong>there</strong>.</p><p>Second line.</p>"),
    ).toBe("Hi there.\n\nSecond line.");
  });

  it("keeps list items on their own lines", () => {
    expect(replyHtmlToText("<ul><li>One</li><li>Two</li></ul>")).toBe(
      "• One\n• Two",
    );
  });

  it("appends a link target when the label differs", () => {
    expect(
      replyHtmlToText(
        '<p>See <a href="https://example.com/report.pdf">the report</a>.</p>',
      ),
    ).toBe("See the report (https://example.com/report.pdf).");
  });

  it("does not repeat a link whose label is the URL", () => {
    expect(
      replyHtmlToText(
        '<p><a href="https://example.com">https://example.com</a></p>',
      ),
    ).toBe("https://example.com");
  });

  it("references an image URL", () => {
    expect(
      replyHtmlToText('<p><img src="https://example.com/a.png"></p>'),
    ).toBe("[Image: https://example.com/a.png]");
  });

  it("decodes entities", () => {
    expect(replyHtmlToText("<p>Tom &amp; Jerry &lt;3</p>")).toBe(
      "Tom & Jerry <3",
    );
  });

  it("does not double-decode an escaped entity", () => {
    expect(replyHtmlToText("<p>They wrote &amp;lt;b&amp;gt;</p>")).toBe(
      "They wrote &lt;b&gt;",
    );
  });

  it("does not double-decode a numeric ampersand", () => {
    expect(replyHtmlToText("<p>They wrote &#38;lt;b&#38;gt;</p>")).toBe(
      "They wrote &lt;b&gt;",
    );
  });

  it("keeps an encoded tag inside a link label as text", () => {
    expect(
      replyHtmlToText(
        '<p><a href="https://example.com">&lt;b&gt;</a></p>',
      ),
    ).toBe("<b> (https://example.com)");
  });

  it("decodes an ampersand in a link URL once", () => {
    expect(
      replyHtmlToText(
        '<p><a href="https://example.com/?a=1&amp;b=2">report</a></p>',
      ),
    ).toBe("report (https://example.com/?a=1&b=2)");
  });

  it("returns an empty string for an empty body", () => {
    expect(replyHtmlToText("")).toBe("");
    expect(replyHtmlToText("<p></p>")).toBe("");
  });
});
