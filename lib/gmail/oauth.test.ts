import { afterEach, describe, expect, it, vi } from "vitest";

import { GmailApiError } from "./errors";
import {
  buildAuthUrl,
  createStateNonce,
  exchangeCode,
  GMAIL_SCOPES,
  PROFILE_SCOPE,
  refreshAccessToken,
} from "./oauth";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("GMAIL_SCOPES", () => {
  it("requires exactly gmail.send and gmail.readonly", () => {
    expect(GMAIL_SCOPES).toEqual([
      "https://www.googleapis.com/auth/gmail.send",
      "https://www.googleapis.com/auth/gmail.readonly",
    ]);
  });
});

describe("createStateNonce", () => {
  it("returns 32 random bytes as base64url", () => {
    const first = createStateNonce();
    const second = createStateNonce();

    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first).not.toBe(second);
  });
});

describe("buildAuthUrl", () => {
  it("builds a consent URL with every scope and offline access", () => {
    const authUrl = buildAuthUrl({
      clientId: "client-id",
      redirectUri: "http://localhost:3000/api/gmail/callback",
      state: "plain-state",
    });
    const url = new URL(authUrl);

    expect(url.origin + url.pathname).toBe(
      "https://accounts.google.com/o/oauth2/v2/auth",
    );
    expect(url.searchParams.get("client_id")).toBe("client-id");
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/gmail/callback",
    );
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe(
      [...GMAIL_SCOPES, PROFILE_SCOPE].join(" "),
    );
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("prompt")).toBe("consent select_account");
    expect(url.searchParams.get("include_granted_scopes")).toBe("true");
    expect(url.searchParams.get("state")).toBe("plain-state");
    expect(url.searchParams.has("login_hint")).toBe(false);
  });

  it("encodes state and login_hint exactly once", () => {
    const state = "state value/with+chars&x=1";
    const loginHint = "ben+test@lehigh.edu";
    const authUrl = buildAuthUrl({
      clientId: "client-id",
      redirectUri: "http://localhost:3000/api/gmail/callback",
      state,
      loginHint,
    });
    const url = new URL(authUrl);

    expect(url.searchParams.get("state")).toBe(state);
    expect(url.searchParams.get("login_hint")).toBe(loginHint);
    expect(authUrl).toContain("state=state+value%2Fwith%2Bchars%26x%3D1");
    expect(authUrl).toContain("login_hint=ben%2Btest%40lehigh.edu");
  });
});

describe("exchangeCode", () => {
  const input = {
    code: "auth-code",
    clientId: "client-id",
    clientSecret: "client-secret",
    redirectUri: "http://localhost:3000/api/gmail/callback",
  };

  it("posts the code and maps the token response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        access_token: "access-token",
        refresh_token: "refresh-token",
        expires_in: 3600,
        scope: GMAIL_SCOPES.join(" "),
        token_type: "Bearer",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const before = Date.now();
    const tokens = await exchangeCode(input);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(init.method).toBe("POST");

    const params = init.body as URLSearchParams;
    expect(params.get("grant_type")).toBe("authorization_code");
    expect(params.get("code")).toBe("auth-code");
    expect(params.get("client_id")).toBe("client-id");
    expect(params.get("client_secret")).toBe("client-secret");
    expect(params.get("redirect_uri")).toBe(input.redirectUri);

    expect(tokens.accessToken).toBe("access-token");
    expect(tokens.refreshToken).toBe("refresh-token");
    expect(tokens.scope).toBe(GMAIL_SCOPES.join(" "));
    expect(tokens.tokenType).toBe("Bearer");
    expect(tokens.expiresAt).toBeGreaterThanOrEqual(before + 3_600_000);
    expect(tokens.expiresAt).toBeLessThanOrEqual(Date.now() + 3_600_000);
  });

  it("prefers expiry_date when Google returns it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({ access_token: "a", expiry_date: 1_900_000_000_000 }),
      ),
    );

    const tokens = await exchangeCode(input);
    expect(tokens.expiresAt).toBe(1_900_000_000_000);
  });

  it("throws a GmailApiError when no access token is returned", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ token_type: "Bearer" })),
    );

    await expect(exchangeCode(input)).rejects.toBeInstanceOf(GmailApiError);
  });

  it("maps an invalid_grant token error to authError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(
          { error: "invalid_grant", error_description: "Bad Request" },
          400,
        ),
      ),
    );

    const error = await exchangeCode(input).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(GmailApiError);
    const gmailError = error as GmailApiError;
    expect(gmailError.status).toBe(400);
    expect(gmailError.reason).toBe("invalid_grant");
    expect(gmailError.authError).toBe(true);
    expect(gmailError.message).not.toContain("client-secret");
  });
});

describe("refreshAccessToken", () => {
  const input = {
    refreshToken: "refresh-token",
    clientId: "client-id",
    clientSecret: "client-secret",
  };

  it("returns a fresh access token and expiry", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ access_token: "fresh-token", expires_in: 1800 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const before = Date.now();
    const result = await refreshAccessToken(input);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    const params = init.body as URLSearchParams;
    expect(params.get("grant_type")).toBe("refresh_token");
    expect(params.get("refresh_token")).toBe("refresh-token");
    expect(params.get("client_id")).toBe("client-id");
    expect(params.get("client_secret")).toBe("client-secret");

    expect(result.accessToken).toBe("fresh-token");
    expect(result.expiresAt).toBeGreaterThanOrEqual(before + 1_800_000);
    expect(result.expiresAt).toBeLessThanOrEqual(Date.now() + 1_800_000);
  });

  it("returns a null expiry when Google omits expires_in", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ access_token: "fresh-token" })),
    );

    await expect(refreshAccessToken(input)).resolves.toEqual({
      accessToken: "fresh-token",
      expiresAt: null,
    });
  });

  it("maps invalid_grant to a non-retryable authError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse(
          { error: "invalid_grant", error_description: "Token has been expired or revoked." },
          400,
        ),
      ),
    );

    const error = (await refreshAccessToken(input).catch(
      (caught: unknown) => caught,
    )) as GmailApiError;

    expect(error).toBeInstanceOf(GmailApiError);
    expect(error.authError).toBe(true);
    expect(error.retryable).toBe(false);
    expect(error.reason).toBe("invalid_grant");
  });

  it("marks 5xx as retryable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ error: "backendError" }, 503)),
    );

    const error = (await refreshAccessToken(input).catch(
      (caught: unknown) => caught,
    )) as GmailApiError;

    expect(error).toBeInstanceOf(GmailApiError);
    expect(error.retryable).toBe(true);
    expect(error.authError).toBe(false);
  });
});
