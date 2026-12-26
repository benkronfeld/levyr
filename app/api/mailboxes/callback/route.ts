import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { getOwner } from "@/lib/auth/current-user";
import { avatarMetadata, fetchGooglePicture } from "@/lib/auth/google-avatar";
import { isOwnerEmail } from "@/lib/auth/owner";
import { env } from "@/lib/env";
import { encryptToken } from "@/lib/crypto/token-cipher";
import { getEncryptionKey } from "@/lib/crypto/server-key";
import { recordAppError } from "@/lib/health/record";
import { getProfile } from "@/lib/gmail/client";
import { GmailApiError, isInvalidGrant } from "@/lib/gmail/errors";
import { exchangeCode, GMAIL_SCOPES } from "@/lib/gmail/oauth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { upsertMailboxFromOAuth } from "@/lib/supabase/mailboxes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "gatherer_oauth_state";
const STATE_COOKIE_PATH = "/api/mailboxes";

/** Only these Google error codes are surfaced; everything else collapses. */
const SAFE_OAUTH_ERRORS: Record<string, string> = {
  access_denied: "access_denied",
  admin_policy_enforced: "admin_policy_enforced",
  invalid_scope: "invalid_scope",
  invalid_request: "invalid_request",
  server_error: "oauth_server_error",
  temporarily_unavailable: "oauth_unavailable",
};

function clearStateCookie(response: NextResponse): NextResponse {
  response.cookies.set(STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: env.isProduction(),
    path: STATE_COOKIE_PATH,
    maxAge: 0,
  });
  return response;
}

/** Every callback response clears the state cookie, success or failure. */
function redirectToSettings(
  request: Request,
  params: { error: string } | { connected: string },
): NextResponse {
  const target = new URL("/settings", request.url);
  if ("error" in params) {
    target.searchParams.set("error", params.error);
  } else {
    target.searchParams.set("connected", params.connected);
  }

  const response = NextResponse.redirect(target, 302);
  response.headers.set("Cache-Control", "no-store");
  return clearStateCookie(response);
}

function describeError(error: unknown): string {
  if (error instanceof GmailApiError) {
    return `${error.name} status=${error.status} reason=${error.reason ?? "none"}`;
  }
  return error instanceof Error ? error.name : "unknown error";
}

/**
 * Keeps the owner's Google photo when the connected address is their own.
 * Best effort: it never fails the mailbox connect.
 */
async function saveOwnerAvatar(address: string, accessToken: string): Promise<void> {
  try {
    const owner = await getOwner();
    if (owner === null || !isOwnerEmail(address, owner.email)) return;

    const picture = await fetchGooglePicture(accessToken);
    if (picture === null) return;

    const { error } = await supabaseAdmin().auth.admin.updateUserById(owner.id, {
      user_metadata: avatarMetadata(picture, owner.email),
    });
    if (error !== null) console.error("Saving the account photo failed.");
  } catch (error) {
    console.error("Saving the account photo failed:", describeError(error));
  }
}

export async function GET(request: Request): Promise<Response> {
  // The proxy lets this path through, so the owner check happens here.
  if ((await getOwner()) === null) {
    return redirectToSettings(request, { error: "state_mismatch" });
  }

  const query = new URL(request.url).searchParams;
  const code = query.get("code");
  const state = query.get("state");
  const oauthError = query.get("error");

  const cookieState = (await cookies()).get(STATE_COOKIE)?.value ?? null;

  if (oauthError) {
    return redirectToSettings(request, {
      error: SAFE_OAUTH_ERRORS[oauthError] ?? "oauth_error",
    });
  }

  if (!code || !state || !cookieState || state !== cookieState) {
    return redirectToSettings(request, { error: "state_mismatch" });
  }

  let stage = "exchange";
  try {
    const tokens = await exchangeCode({
      code,
      clientId: env.googleClientId(),
      clientSecret: env.googleClientSecret(),
      redirectUri: env.googleRedirectUri(),
    });

    const refreshToken = tokens.refreshToken;
    if (!refreshToken) {
      return redirectToSettings(request, { error: "no_refresh_token" });
    }

    const granted = new Set((tokens.scope ?? "").split(/\s+/).filter(Boolean));
    const hasAllScopes = GMAIL_SCOPES.every((scope: string) => granted.has(scope));
    if (!hasAllScopes) {
      return redirectToSettings(request, { error: "missing_scope" });
    }

    stage = "profile";
    const profile = await getProfile(tokens.accessToken);

    stage = "persist";
    const refreshTokenEnc = encryptToken(refreshToken, getEncryptionKey());
    await upsertMailboxFromOAuth({
      address: profile.emailAddress,
      refreshTokenEnc,
      historyId: profile.historyId ?? null,
    });
    await saveOwnerAvatar(profile.emailAddress, tokens.accessToken);

    return redirectToSettings(request, { connected: profile.emailAddress });
  } catch (error) {
    console.error(`OAuth callback failed during ${stage}:`, describeError(error));
    await recordAppError({
      scope: "mailbox",
      code: `connect_${stage}_failed`,
      message: "Connecting a Gmail mailbox failed.",
    });
    return redirectToSettings(request, {
      error: isInvalidGrant(error) ? "invalid_grant" : "callback_failed",
    });
  }
}
