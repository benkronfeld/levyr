import { describe, expect, it } from "vitest";

import {
  extractCompanyLogoUrl,
  fallbackCompanyLogoUrl,
  isSafeLogoSiteUrl,
} from "./logo";

const PAGE = "https://www.example.com/about";

describe("extractCompanyLogoUrl", () => {
  it("prefers an apple-touch icon over larger favicons", () => {
    const html = `
      <link rel="icon" sizes="192x192" href="/icon-192.png">
      <link rel="apple-touch-icon" href="/apple-touch-icon.png">
    `;

    expect(extractCompanyLogoUrl(html, PAGE)).toBe(
      "https://www.example.com/apple-touch-icon.png",
    );
  });

  it("picks the largest declared raster icon", () => {
    const html = `
      <link rel="icon" sizes="32x32" href="/favicon-32.png">
      <link rel="icon" sizes="192x192" href="/favicon-192.png">
    `;

    expect(extractCompanyLogoUrl(html, PAGE)).toBe(
      "https://www.example.com/favicon-192.png",
    );
  });

  it("prefers an SVG over a raster icon", () => {
    const html = `
      <link rel="icon" type="image/png" sizes="192x192" href="/icon.png">
      <link rel="icon" type="image/svg+xml" href="/icon.svg">
    `;

    expect(extractCompanyLogoUrl(html, PAGE)).toBe(
      "https://www.example.com/icon.svg",
    );
  });

  it("resolves relative URLs and decodes HTML entities", () => {
    const html =
      '<link rel="apple-touch-icon" href="images/logo.png?w=180&amp;h=180">';

    expect(extractCompanyLogoUrl(html, PAGE)).toBe(
      "https://www.example.com/images/logo.png?w=180&h=180",
    );
  });

  it("falls back to the site root's favicon.ico when nothing is declared", () => {
    expect(extractCompanyLogoUrl("<html><head></head></html>", PAGE)).toBe(
      "https://www.example.com/favicon.ico",
    );
  });

  it("ignores data URIs and mask icons", () => {
    const html = `
      <link rel="icon" href="data:image/svg+xml,<svg></svg>">
      <link rel="mask-icon" href="/mask.svg">
    `;

    expect(extractCompanyLogoUrl(html, PAGE)).toBe(
      "https://www.example.com/favicon.ico",
    );
  });

  it("returns null for an unparseable page URL", () => {
    expect(extractCompanyLogoUrl("<html></html>", "not a url")).toBeNull();
  });
});

describe("fallbackCompanyLogoUrl", () => {
  it("points at the site root's favicon.ico", () => {
    expect(fallbackCompanyLogoUrl("https://www.nardello.com/about")).toBe(
      "https://www.nardello.com/favicon.ico",
    );
  });

  it("returns null without a usable website", () => {
    expect(fallbackCompanyLogoUrl(null)).toBeNull();
    expect(fallbackCompanyLogoUrl("not a url")).toBeNull();
  });
});

describe("isSafeLogoSiteUrl", () => {
  it("accepts public http(s) hosts", () => {
    expect(isSafeLogoSiteUrl("https://www.nardello.com")).toBe(true);
    expect(isSafeLogoSiteUrl("http://acme.com/about")).toBe(true);
  });

  it("rejects loopback, internal names, and non-http schemes", () => {
    expect(isSafeLogoSiteUrl("http://localhost:3000")).toBe(false);
    expect(isSafeLogoSiteUrl("http://localhost.:3000")).toBe(false);
    expect(isSafeLogoSiteUrl("http://service.internal.")).toBe(false);
    expect(isSafeLogoSiteUrl("http://127.0.0.1")).toBe(false);
    expect(isSafeLogoSiteUrl("http://[::1]")).toBe(false);
    expect(isSafeLogoSiteUrl("http://printer.local")).toBe(false);
    expect(isSafeLogoSiteUrl("http://service.internal")).toBe(false);
    expect(isSafeLogoSiteUrl("ftp://example.com")).toBe(false);
    expect(isSafeLogoSiteUrl("https://user:pass@example.com")).toBe(false);
  });
});
