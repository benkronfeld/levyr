import { describe, expect, it } from "vitest";

import { toEditorHtml } from "./gmail";
import { formatEmailHtml, formatEmailText } from "./html";

describe("formatEmailHtml", () => {
  it("writes one div per composer line with no styling of its own", () => {
    expect(formatEmailHtml("<div>Hi Jane,</div><div></div><div>Ben</div><div>Lehigh</div>")).toBe(
      '<div dir="ltr"><div>Hi Jane,</div><div><br></div><div>Ben</div><div>Lehigh</div></div>',
    );
  });

  it("keeps the blank line between paragraphs of an older template", () => {
    expect(formatEmailHtml("<p>One</p><p>Two</p><ul><li><p>Item</p></li></ul>")).toBe(
      '<div dir="ltr"><div>One</div><div><br></div><div>Two</div><div><br></div><ul><li style="margin-left:15px">Item</li></ul></div>',
    );
  });

  it("does not double a blank line the author already typed", () => {
    expect(formatEmailHtml("<p>One</p><p></p><p>Two</p>")).toBe(
      '<div dir="ltr"><div>One</div><div><br></div><div>Two</div></div>',
    );
  });

  it("removes pasted styling and wrappers", () => {
    expect(
      formatEmailHtml(
        '<p class="MsoNormal" style="font-family:Calibri;margin:0"><span style="font-size:11pt"><strong>Hi</strong> <em>there</em></span></p>',
      ),
    ).toBe('<div dir="ltr"><div><b>Hi</b> <i>there</i></div></div>');
  });

  it("keeps links and images without the composer's extra attributes", () => {
    expect(
      formatEmailHtml(
        '<div><a target="_blank" rel="noopener" href="https://example.com?a=1&amp;b=2">site</a></div><img src="https://example.com/a.png" class="x">',
      ),
    ).toBe(
      '<div dir="ltr"><div><a href="https://example.com?a=1&amp;b=2">site</a></div><img src="https://example.com/a.png"></div>',
    );
  });

  it("keeps a signature's own styling inside Gmail's signature block", () => {
    const html = formatEmailHtml(
      '<div>Hi</div><div><br></div><div dir="ltr" class="gmail_signature" data-smartmail="gmail_signature"><p><span style="color:#888888" class="x">Ben</span></p><p>Lehigh</p></div>',
    );

    expect(html).toBe(
      '<div dir="ltr"><div>Hi</div><div><br></div><div dir="ltr" class="gmail_signature" data-smartmail="gmail_signature"><div><span style="color:#888888">Ben</span></div><div>Lehigh</div></div></div>',
    );
  });

  it("leaves the tracking image last and untouched", () => {
    const pixel = '<img src="https://example.com/p" width="1" height="1" alt="" style="display:none">';

    expect(formatEmailHtml(`<p>Hi</p>${pixel}`)).toBe(`<div dir="ltr"><div>Hi</div></div>${pixel}`);
  });

  it("keeps typed runs of spaces", () => {
    expect(formatEmailHtml("<div>a   b</div>")).toBe('<div dir="ltr"><div>a&nbsp;&nbsp; b</div></div>');
  });
});

describe("formatEmailText", () => {
  it("writes emphasis, links, and lists the way Gmail's plain part does", () => {
    expect(
      formatEmailText(
        '<div><b>Bold</b> <i>it</i> <a href="https://example.com">link</a></div><ul><li><p>One</p></li></ul><ol><li><p>Two</p></li></ol>',
      ),
    ).toBe("*Bold* *it* link <https://example.com>\n   - One\n   1. Two");
  });

  it("hard-wraps long lines at 76 columns", () => {
    const text = formatEmailText(`<div>${"word ".repeat(60)}</div>`);

    expect(text.split("\n").length).toBeGreaterThan(3);
    expect(text.split("\n").every((line) => line.length <= 76)).toBe(true);
  });
});

describe("toEditorHtml", () => {
  it("shows an older template as the lines that will be sent, and is stable", () => {
    const once = toEditorHtml("<p>One</p><p>Two</p>");

    expect(once).toBe("<div>One</div><div></div><div>Two</div>");
    expect(toEditorHtml(once)).toBe(once);
  });
});
