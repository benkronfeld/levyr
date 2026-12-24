import { describe, expect, it } from "vitest";

import { extractSiteName } from "./site-name";

function html(head: string): string {
  return `<!doctype html><html><head>${head}</head><body></body></html>`;
}

describe("extractSiteName", () => {
  it("prefers og:site_name over the title", () => {
    expect(
      extractSiteName(
        html(
          '<meta property="og:site_name" content="Atano"><title>Atano | AI agents</title>',
        ),
        "getatano.com",
      ),
    ).toBe("Atano");
  });

  it("falls back to application-name and the iOS title", () => {
    expect(
      extractSiteName(
        html('<meta name="application-name" content="Atano"><title>Home</title>'),
        "getatano.com",
      ),
    ).toBe("Atano");
    expect(
      extractSiteName(
        html(
          '<meta name="apple-mobile-web-app-title" content="Atano"><title>Home</title>',
        ),
        "getatano.com",
      ),
    ).toBe("Atano");
  });

  it("uses a plain title when the page declares nothing else", () => {
    expect(extractSiteName(html("<title>Atano</title>"), "getatano.com")).toBe(
      "Atano",
    );
  });

  it("picks the brand segment, not the page name", () => {
    expect(
      extractSiteName(html("<title>Home | Atano</title>"), "getatano.com"),
    ).toBe("Atano");
    expect(
      extractSiteName(
        html("<title>Atano | AI agents for sales</title>"),
        "getatano.com",
      ),
    ).toBe("Atano");
    expect(
      extractSiteName(html("<title>Acme Ltd - We build widgets</title>"), "acme.com"),
    ).toBe("Acme Ltd");
    expect(
      extractSiteName(html("<title>Atano: AI agents for sales</title>"), "getatano.com"),
    ).toBe("Atano");
    expect(
      extractSiteName(html("<title>Home \\ Anthropic</title>"), "anthropic.com"),
    ).toBe("Anthropic");
  });

  it("does not treat the domain as a company name", () => {
    expect(
      extractSiteName(
        html(
          '<meta property="og:site_name" content="getatano.com"><title>Atano</title>',
        ),
        "getatano.com",
      ),
    ).toBe("Atano");
    expect(
      extractSiteName(html("<title>getatano.com</title>"), "getatano.com"),
    ).toBeNull();
  });

  it("decodes entities and collapses whitespace", () => {
    expect(
      extractSiteName(html("<title>Acme &amp; Co</title>"), "acme.com"),
    ).toBe("Acme & Co");
    expect(
      extractSiteName(html("<title>\n  Atano   Labs \n</title>"), "atano.com"),
    ).toBe("Atano Labs");
  });

  it("drops an out-of-range numeric entity instead of throwing", () => {
    expect(() =>
      extractSiteName(html("<title>Acme &#x110000; Labs</title>"), "acme.com"),
    ).not.toThrow();
    expect(
      extractSiteName(html("<title>Atano &#1114112;</title>"), "getatano.com"),
    ).toBe("Atano");
  });

  it("returns null for placeholder and bot-check pages", () => {
    expect(extractSiteName(html("<title>Just a moment...</title>"), "acme.com")).toBeNull();
    expect(extractSiteName(html("<title>Home</title>"), "acme.com")).toBeNull();
    expect(extractSiteName(html("<title>404 Not Found</title>"), "acme.com")).toBeNull();
    expect(extractSiteName(html(""), "acme.com")).toBeNull();
  });

  it("ignores meta tags inside scripts", () => {
    expect(
      extractSiteName(
        html(
          '<script>var s = \'<meta property="og:site_name" content="Tracker">\';</script><title>Atano</title>',
        ),
        "getatano.com",
      ),
    ).toBe("Atano");
  });

  it("handles two-part public suffixes", () => {
    expect(
      extractSiteName(html("<title>Home | Acme</title>"), "acme.co.uk"),
    ).toBe("Acme");
  });
});
