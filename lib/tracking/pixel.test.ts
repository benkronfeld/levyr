import { describe, expect, it } from "vitest";

import { GIF_BYTES, gifResponse, TRANSPARENT_GIF } from "./gif";
import {
  hasOwnerSessionCookie,
  isProbableProxy,
  isValidTrackingToken,
  stripPngSuffix,
  type ProxyCheckInput,
} from "./pixel";

const NOW = new Date("2026-11-15T12:00:00.000Z");

function check(overrides: Partial<ProxyCheckInput> = {}): boolean {
  return isProbableProxy({
    userAgent: null,
    purpose: null,
    sentAt: null,
    now: NOW,
    ...overrides,
  });
}

describe("isProbableProxy", () => {
  it("flags every known proxy user-agent class, case-insensitively", () => {
    const agents = [
      "Mozilla/5.0 (compatible; GoogleImageProxy)",
      "Mozilla/5.0 (compatible; Googlebot-Image/1.0)",
      "Apple Mail Privacy Protection",
      "Mozilla/5.0 Apple-Mail-Privacy-Proxy",
      "Mozilla/5.0 (compatible; Yahoo! Slurp/3.0)",
      "Mimecast Link Scanner",
      "Proofpoint URL Defense",
      "Barracuda Sentinel",
    ];

    for (const userAgent of agents) {
      expect(check({ userAgent }), userAgent).toBe(true);
    }

    expect(check({ userAgent: "GOOGLEIMAGEPROXY" })).toBe(true);
    expect(check({ userAgent: "proofPOINT" })).toBe(true);
  });

  it("does not flag an ordinary mail-client user agent by itself", () => {
    expect(
      check({
        userAgent:
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
      }),
    ).toBe(false);
    expect(check({ userAgent: "" })).toBe(false);
    expect(check({ userAgent: null })).toBe(false);
  });

  it("flags prefetch and preview purpose headers", () => {
    expect(check({ purpose: "prefetch" })).toBe(true);
    expect(check({ purpose: "x-purpose: prefetch" })).toBe(true);
    expect(check({ purpose: "PREFETCHING" })).toBe(true);
    expect(check({ purpose: "preview" })).toBe(true);
    expect(check({ purpose: "Preview" })).toBe(true);
    expect(check({ purpose: "no-cors" })).toBe(false);
    expect(check({ purpose: "" })).toBe(false);
    expect(check({ purpose: null })).toBe(false);
  });

  it("flags a fetch exactly 15 seconds after send, but not later", () => {
    const sentAt = new Date(NOW.getTime() - 15_000).toISOString();
    expect(check({ sentAt })).toBe(true);

    const justOutside = new Date(NOW.getTime() - 15_001).toISOString();
    expect(check({ sentAt: justOutside })).toBe(false);

    const justInside = new Date(NOW.getTime() - 14_999).toISOString();
    expect(check({ sentAt: justInside })).toBe(true);

    const sameInstant = NOW.toISOString();
    expect(check({ sentAt: sameInstant })).toBe(true);
  });

  it("ignores a missing, blank, or unparseable sentAt", () => {
    expect(check({ sentAt: null })).toBe(false);
    expect(check({ sentAt: undefined })).toBe(false);
    expect(check({ sentAt: "" })).toBe(false);
    expect(check({ sentAt: "   " })).toBe(false);
    expect(check({ sentAt: "not-a-timestamp" })).toBe(false);
  });

  it("flags when several benign signals combine", () => {
    expect(
      check({
        userAgent: "Mozilla/5.0",
        purpose: "preview",
        sentAt: new Date(NOW.getTime() - 5_000).toISOString(),
      }),
    ).toBe(true);
  });
});

describe("hasOwnerSessionCookie", () => {
  it("matches a plain Supabase auth cookie", () => {
    expect(hasOwnerSessionCookie([{ name: "sb-abcdefgh-auth-token" }])).toBe(
      true,
    );
  });

  it("matches every chunk of a chunked session cookie", () => {
    expect(hasOwnerSessionCookie([{ name: "sb-abcdefgh-auth-token.0" }])).toBe(
      true,
    );
    expect(hasOwnerSessionCookie([{ name: "sb-abcdefgh-auth-token.10" }])).toBe(
      true,
    );
    expect(
      hasOwnerSessionCookie([
        { name: "theme" },
        { name: "sb-abcdefgh-auth-token.1" },
      ]),
    ).toBe(true);
  });

  it("ignores unrelated cookies and non-auth Supabase cookies", () => {
    expect(hasOwnerSessionCookie([])).toBe(false);
    expect(hasOwnerSessionCookie([{ name: "theme" }])).toBe(false);
    expect(hasOwnerSessionCookie([{ name: "gatherer_spike" }])).toBe(false);
    expect(
      hasOwnerSessionCookie([{ name: "sb-abcdefgh-auth-token-code-verifier" }]),
    ).toBe(false);
    expect(hasOwnerSessionCookie([{ name: "x-sb-abc-auth-token" }])).toBe(
      false,
    );
  });
});

describe("stripPngSuffix", () => {
  it("removes a single trailing .png in any case", () => {
    expect(stripPngSuffix("abc123.png")).toBe("abc123");
    expect(stripPngSuffix("abc123.PNG")).toBe("abc123");
    expect(stripPngSuffix("abc123")).toBe("abc123");
    expect(stripPngSuffix("a.png.png")).toBe("a.png");
    expect(stripPngSuffix("")).toBe("");
  });
});

describe("isValidTrackingToken", () => {
  it("accepts 1–128 URL-safe characters", () => {
    expect(isValidTrackingToken("a")).toBe(true);
    expect(isValidTrackingToken("ABCdef0123456789_-")).toBe(true);
    expect(isValidTrackingToken("a".repeat(128))).toBe(true);
  });

  it("rejects empty, oversized, or unsafe tokens", () => {
    expect(isValidTrackingToken("")).toBe(false);
    expect(isValidTrackingToken("a".repeat(129))).toBe(false);
    expect(isValidTrackingToken("abc.png")).toBe(false);
    expect(isValidTrackingToken("abc/def")).toBe(false);
    expect(isValidTrackingToken("abc def")).toBe(false);
    expect(isValidTrackingToken("abc+def")).toBe(false);
  });
});

describe("gifResponse", () => {
  it("ships the canonical 43-byte transparent GIF", () => {
    expect(GIF_BYTES).toBe(43);
    expect(TRANSPARENT_GIF.byteLength).toBe(43);
    expect(TRANSPARENT_GIF.subarray(0, 6).toString("ascii")).toBe("GIF89a");
    expect(TRANSPARENT_GIF[TRANSPARENT_GIF.length - 1]).toBe(0x3b);
  });

  it("returns an uncacheable, non-sniffable image response", () => {
    const response = gifResponse();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/gif");
    expect(response.headers.get("content-length")).toBe("43");
    expect(response.headers.get("cache-control")).toBe(
      "no-store, no-cache, must-revalidate",
    );
    expect(response.headers.get("pragma")).toBe("no-cache");
    expect(response.headers.get("expires")).toBe("0");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
  });
});
