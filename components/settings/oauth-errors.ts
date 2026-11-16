/**
 * Copy for the OAuth callback's `?error=` codes. The callback is public but
 * lands back on the owner-only settings page, so the code map is client-safe.
 */

const OAUTH_ERROR_COPY: Record<string, string> = {
  access_denied: "Google sign-in was cancelled or access was denied.",
  admin_policy_enforced:
    "Google Workspace admin policy blocked the connection. Ask the workspace admin to allow the app.",
  no_refresh_token:
    "Google did not return a refresh token. Reconnect and approve offline access.",
  missing_scope:
    "The required Gmail scopes were not granted. Reconnect and approve all requested permissions.",
  invalid_grant: "Google rejected the stored grant. Reconnect the mailbox.",
  state_mismatch: "The OAuth state did not match. Start the connection again.",
  callback_failed: "The OAuth callback failed. Check the server logs and try again.",
  oauth_server_error: "Google reported a server error. Try connecting again.",
  oauth_unavailable: "Google was temporarily unavailable. Try connecting again.",
  oauth_error: "Google returned an OAuth error. Try connecting again.",
};

/** Human copy for a callback error code, with a safe generic fallback. */
export function oauthErrorText(code: string): string {
  const known = OAUTH_ERROR_COPY[code];
  if (known !== undefined) return known;
  return `Connection failed: ${code.replace(/_/g, " ")}.`;
}
