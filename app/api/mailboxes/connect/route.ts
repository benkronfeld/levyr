import { NextResponse } from "next/server";

import { isSpikeUnlocked, lockedResponse } from "@/lib/spike/guard";
import { buildAuthUrl, createStateNonce } from "@/lib/gmail/oauth";
import { env } from "@/lib/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "gatherer_oauth_state";
const STATE_COOKIE_PATH = "/api/mailboxes";
const STATE_MAX_AGE_SECONDS = 600;
const LOGIN_HINT_MAX_LENGTH = 320;

/**
 * Optional hint only; anything empty, oversized, or containing whitespace or
 * control characters is dropped rather than forwarded to Google.
 */
function parseLoginHint(raw: string | null): string | undefined {
  const hint = raw?.trim() ?? "";
  if (hint.length === 0 || hint.length > LOGIN_HINT_MAX_LENGTH) return undefined;
  if (/[\s\u0000-\u001f\u007f]/.test(hint)) return undefined;
  return hint;
}

export async function GET(request: Request): Promise<Response> {
  if (!(await isSpikeUnlocked())) return lockedResponse();

  const loginHint = parseLoginHint(new URL(request.url).searchParams.get("login_hint"));

  try {
    const redirectUri = env.googleRedirectUri();

    // The OAuth state cookie is host-scoped: starting the flow on one origin and
    // finishing on another always fails (and a stale production URI in a local
    // `.env` used to end in a bare 404). Refuse early with an actionable error.
    const requestOrigin = new URL(request.url).origin;
    if (!env.isProduction() && new URL(redirectUri).origin !== requestOrigin) {
      return NextResponse.json(
        {
          error: "redirect_uri_mismatch",
          message: `GOOGLE_REDIRECT_URI is ${redirectUri}, but this app is running at ${requestOrigin}. Set the local .env value to ${requestOrigin}/api/mailboxes/callback and restart the dev server.`,
        },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }

    const state = createStateNonce();
    // Always the configured redirect URI; never derived from the request host.
    const authUrl = buildAuthUrl({
      clientId: env.googleClientId(),
      redirectUri,
      state,
      loginHint,
    });

    const response = NextResponse.redirect(authUrl, 302);
    response.headers.set("Cache-Control", "no-store");
    response.cookies.set(STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "lax",
      secure: env.isProduction(),
      path: STATE_COOKIE_PATH,
      maxAge: STATE_MAX_AGE_SECONDS,
    });
    return response;
  } catch (error) {
    console.error(
      "GET /api/mailboxes/connect failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return NextResponse.json(
      { error: "oauth_not_configured" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
