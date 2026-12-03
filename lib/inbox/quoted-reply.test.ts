import { describe, expect, it } from "vitest";

import { stripQuotedReplyHtml, stripQuotedReplyText } from "./quoted-reply";

describe("stripQuotedReplyHtml", () => {
  it("drops Gmail's quote wrapper and attribution", () => {
    const html =
      '<div dir="ltr"><div>Happy to grab coffee.</div><div>Phil</div></div><br>' +
      '<div class="gmail_quote gmail_quote_container">' +
      '<div class="gmail_attr">On Wed, Dec 2, 2026 at 6:11 AM &lt;bek229@lehigh.edu&gt; wrote:<br></div>' +
      '<blockquote class="gmail_quote">Hi Phil,</blockquote></div>';

    expect(stripQuotedReplyHtml(html)).toBe(
      '<div dir="ltr"><div>Happy to grab coffee.</div><div>Phil</div></div>',
    );
  });

  it("drops Apple Mail's citation and attribution", () => {
    const html =
      "<div>Sounds good, see you then.</div><div><br></div>" +
      "<div>On Dec 2, 2026, at 6:11 AM, Phil Hofman &lt;phofman@meta.com&gt; wrote:</div>" +
      "<blockquote type=\"cite\"><div>Hi Phil,</div></blockquote>";

    expect(stripQuotedReplyHtml(html)).toBe(
      "<div>Sounds good, see you then.</div><div><br></div>",
    );
  });

  it("drops Outlook's divider and reply header", () => {
    const html =
      '<p class="MsoNormal">Thanks!</p><div id="appendonsend"></div>' +
      '<hr id="stopSpelling"><div id="divRplyFwdMsg"><b>From:</b> Ben</div>';

    expect(stripQuotedReplyHtml(html)).toBe(
      '<p class="MsoNormal">Thanks!</p>',
    );
  });

  it("drops a bare cite quote", () => {
    expect(stripQuotedReplyHtml("<p>Yes.</p><blockquote type=\"cite\">Old</blockquote>")).toBe(
      "<p>Yes.</p>",
    );
  });

  it("drops Outlook mobile's reference container", () => {
    const html =
      "<div>Yes, that works.</div>" +
      '<div id="x_mail-editor-reference-message-container"><b>From:</b> Ben</div>';

    expect(stripQuotedReplyHtml(html)).toBe("<div>Yes, that works.</div>");
  });

  it("drops Yahoo's quoted wrapper", () => {
    const html =
      "<p>Thanks.</p>" +
      '<div id="yahoo_quoted_12345"><div>On Dec 2, 2026 Phil wrote:</div></div>';

    expect(stripQuotedReplyHtml(html)).toBe("<p>Thanks.</p>");
  });

  it("leaves a body with no quote unchanged", () => {
    const html = "<p>Just a plain reply.</p>";
    expect(stripQuotedReplyHtml(html)).toBe(html);
  });

  it("keeps a quote-only body rather than emptying it", () => {
    const html = '<blockquote type="cite">Original message</blockquote>';
    expect(stripQuotedReplyHtml(html)).toBe(html);
  });

  it("does not treat ordinary prose as an attribution", () => {
    const html = "<p>On Monday we wrote: a plan.</p>";
    expect(stripQuotedReplyHtml(html)).toBe(html);
  });
});

describe("stripQuotedReplyText", () => {
  it("drops the quoted original and its attribution", () => {
    const text =
      "Thanks, that works!\n\nOn Wed, Dec 2, 2026 at 6:11 AM <bek229@lehigh.edu> wrote:\n> Hi Phil,\n> original";

    expect(stripQuotedReplyText(text)).toBe("Thanks, that works!");
  });

  it("drops a >-quoted block", () => {
    expect(stripQuotedReplyText("Yes, see you then.\n\n> Hi Phil,")).toBe(
      "Yes, see you then.",
    );
  });

  it("drops Outlook's plain header block", () => {
    const text = "Thanks!\n\n-----Original Message-----\nFrom: Ben\nSent: Tuesday";
    expect(stripQuotedReplyText(text)).toBe("Thanks!");
  });

  it("keeps ordinary prose that starts with On without a date", () => {
    const text = "Hi there.\nOn the call, she wrote:";
    expect(stripQuotedReplyText(text)).toBe(text);
  });

  it("leaves text with no quote unchanged", () => {
    const text = "Just a plain reply.\nTwo lines.";
    expect(stripQuotedReplyText(text)).toBe(text);
  });

  it("keeps a bottom-posted reply's quoted body rather than emptying it", () => {
    const text = "> original message";
    expect(stripQuotedReplyText(text)).toBe(text);
  });
});
