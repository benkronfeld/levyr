import { describe, expect, it } from "vitest";

import { formatEmailHtml } from "./html";

describe("formatEmailHtml", () => {
  it("wraps the body in the shared email document styling", () => {
    const html = formatEmailHtml("<p>Hi</p>");

    expect(html).toContain('style="font-family:Arial,Helvetica,sans-serif');
    expect(html).toContain("line-height:1.4");
    expect(html.endsWith("<p style=\"margin:0 0 1.4em\">Hi</p></div>")).toBe(
      true,
    );
  });

  it("gives every paragraph the same blank-line rhythm, attributes intact", () => {
    const html = formatEmailHtml(
      '<p>One</p><p class="x">Two</p><ul><li>Item</li></ul>',
    );

    expect(html).toContain('<p style="margin:0 0 1.4em">One</p>');
    expect(html).toContain('<p class="x" style="margin:0 0 1.4em">Two</p>');
    expect(html).toContain("<ul style=");
    expect(html).toContain("<li style=");
  });

  it("keeps an existing inline style and lets it win", () => {
    const footer =
      '<p style="margin-top:24px;font-size:12px;color:#6b7280">Footer</p>';

    expect(formatEmailHtml(footer)).toContain(
      '<p style="margin:0 0 1.4em;margin-top:24px;font-size:12px;color:#6b7280">Footer</p>',
    );
  });

  it("styles a self-closing tracking image without corrupting it", () => {
    const html = formatEmailHtml(
      '<img src="https://example.com/p.png" width="1" height="1" style="display:none" />',
    );

    expect(html).toContain(
      '<img src="https://example.com/p.png" width="1" height="1" style="max-width:100%;height:auto;display:none">',
    );
    expect(html).not.toContain("/ style=");
  });

  it("leaves inline markup and links untouched", () => {
    const html = formatEmailHtml(
      '<p>Hi <strong>there</strong> <a href="https://example.com">site</a></p>',
    );

    expect(html).toContain(
      '<strong>there</strong> <a href="https://example.com">site</a>',
    );
  });
});
