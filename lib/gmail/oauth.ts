import { randomBytes } from "node:crypto";

import { GmailApiError } from "./errors";
import type { OAuthTokenSet } from "./types";

/**
 * Exactly the scopes the spike needs: send mail and read mailbox history.
 * Kept as a frozen list so callers cannot accidentally widen the grant.
 */
export const GMAIL_SCOPES: readonly string[] = Object.freeze([
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.readonly",
]);

/**
 * Requested for the account photo only. Not part of `GMAIL_SCOPES`, so a grant
 * without it still connects the mailbox.
 */
export const PROFILE_SCOPE = "https://www.googleapis.com/auth/userinfo.profile";

const AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const REQUEST_TIMEOUT_MS = 15_000;

interface GoogleTokenResponse {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  expiry_date?: unknown;
  scope?: unknown;
  token_type?: unknown;
  error?: unknown;
  error_description?: unknown;
}

/** 32 cryptographically random bytes, base64url encoded. */
export function createStateNonce(): string {
  return randomBytes(32).toString("base64url");
}

export function buildAuthUrl(input: {
  clientId: string;
  redirectUri: string;
  state: string;
  loginHint?: string;
}): string {
  const url = new URL(AUTH_ENDPOINT);
  const params = url.searchParams;
  params.set("client_id", input.clientId);
  params.set("redirect_uri", input.redirectUri);
  params.set("response_type", "code");
  params.set("scope", [...GMAIL_SCOPES, PROFILE_SCOPE].join(" "));
  params.set("access_type", "offline");
  params.set("prompt", "consent select_account");
  params.set("include_granted_scopes", "true");
  params.set("state", input.state);
  if (input.loginHint) {
    params.set("login_hint", input.loginHint);
  }
  return url.toString();
}

async function postToken(body: URLSearchParams): Promise<Response> {
  try {
    return await fetch(TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch {
    // Never include request parameters (client secret, tokens) in the error.
    throw new GmailApiError("Google OAuth token request failed: network error", {
      retryable: true,
    });
  }
}

async function readTokenBody(response: Response): Promise<GoogleTokenResponse | null> {
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as GoogleTokenResponse;
  } catch {
    return null;
  }
}

function tokenError(response: Response, body: GoogleTokenResponse | null): GmailApiError {
  const error = typeof body?.error === "string" ? body.error : null;
  const description =
    typeof body?.error_description === "string" ? body.error_description : null;
  const reason = error ?? null;
  const detail = description ?? error ?? `status ${response.status}`;

  return new GmailApiError(`Google OAuth token request failed: ${detail}`, {
    status: response.status,
    reason,
    retryable: response.status === 429 || response.status >= 500,
    authError: reason === "invalid_grant" || reason === "invalid_credentials",
  });
}

export async function exchangeCode(input: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<OAuthTokenSet> {
  const response = await postToken(
    new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      redirect_uri: input.redirectUri,
    }),
  );

  const body = await readTokenBody(response);

  if (!response.ok) {
    throw tokenError(response, body);
  }

  if (body === null) {
    throw new GmailApiError(
      "Google OAuth token response was not valid JSON.",
      { status: response.status },
    );
  }

  const accessToken =
    typeof body.access_token === "string" ? body.access_token : null;
  if (!accessToken) {
    // Message deliberately omits any token material.
    throw new GmailApiError(
      "Google OAuth token response did not include an access token.",
      { status: response.status },
    );
  }

  const tokens: OAuthTokenSet = { accessToken };

  if (typeof body.refresh_token === "string") {
    tokens.refreshToken = body.refresh_token;
  }
  if (typeof body.expiry_date === "number") {
    tokens.expiresAt = body.expiry_date;
  } else if (typeof body.expires_in === "number") {
    tokens.expiresAt = Date.now() + body.expires_in * 1000;
  }
  if (typeof body.scope === "string") {
    tokens.scope = body.scope;
  }
  if (typeof body.token_type === "string") {
    tokens.tokenType = body.token_type;
  }

  return tokens;
}

export async function refreshAccessToken(input: {
  refreshToken: string;
  clientId: string;
  clientSecret: string;
}): Promise<{ accessToken: string; expiresAt: number | null }> {
  const response = await postToken(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: input.refreshToken,
      client_id: input.clientId,
      client_secret: input.clientSecret,
    }),
  );

  const body = await readTokenBody(response);

  if (!response.ok) {
    throw tokenError(response, body);
  }

  if (body === null) {
    throw new GmailApiError(
      "Google OAuth refresh response was not valid JSON.",
      { status: response.status },
    );
  }

  const accessToken =
    typeof body.access_token === "string" ? body.access_token : null;
  if (!accessToken) {
    throw new GmailApiError(
      "Google OAuth refresh response did not include an access token.",
      { status: response.status },
    );
  }

  const expiresAt =
    typeof body.expires_in === "number" ? Date.now() + body.expires_in * 1000 : null;

  return { accessToken, expiresAt };
}
