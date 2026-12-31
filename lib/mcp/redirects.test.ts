import { describe, expect, it } from "vitest";

import { providerForRedirectUri } from "./redirects";

describe("redirect allowlist", () => {
  it("names the client behind each allowed address", () => {
    for (const host of ["claude.ai", "claude.com"]) {
      expect(
        providerForRedirectUri(`https://${host}/api/mcp/auth_callback`),
      ).toBe("claude");
    }
  });

  it.each([
    "http://claude.ai/api/mcp/auth_callback",
    "https://claude.ai.evil.com/api/mcp/auth_callback",
    "https://claude.ai@evil.com/api/mcp/auth_callback",
    "https://claude.ai:444/api/mcp/auth_callback",
    "https://claude.ai/api/mcp/auth_callback?x=1",
    "https://claude.ai/api/mcp/auth_callback/",
    "https://chatgpt.com/connector_platform_oauth_redirect",
    "https://chatgpt.com/connector/oauth/abc-123_X",
    "http://localhost:3118/callback",
  ])("refuses %s", (uri) => {
    expect(providerForRedirectUri(uri)).toBeNull();
  });
});
