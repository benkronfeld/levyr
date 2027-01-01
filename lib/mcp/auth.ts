import "server-only";

import { findGrantByAccessHash, touchGrant } from "@/lib/supabase/mcp";

import type { McpConfig } from "./config";
import { hashToken } from "./tokens";
import { MCP_SCOPE, type McpGrant } from "./types";

/**
 * Bearer token check for the MCP endpoint. It reads no cookie and no Supabase
 * session: the token is the only credential.
 */

export type McpAuthResult =
  | { ok: true; grant: McpGrant }
  | { ok: false; response: Response };

function unauthorized(config: McpConfig, tokenSent: boolean): McpAuthResult {
  const metadata = `${config.issuer}/.well-known/oauth-protected-resource/api/mcp`;
  const challenge =
    `Bearer resource_metadata="${metadata}"` +
    (tokenSent ? ', error="invalid_token"' : "");
  return {
    ok: false,
    response: Response.json(
      { error: tokenSent ? "invalid_token" : "unauthorized" },
      { status: 401, headers: { "WWW-Authenticate": challenge } },
    ),
  };
}

function isUsable(grant: McpGrant, config: McpConfig, now: Date): boolean {
  return (
    grant.revokedAt === null &&
    // An unreadable date fails this comparison, so it counts as expired.
    Date.parse(grant.expiresAt) > now.getTime() &&
    grant.scopes.includes(MCP_SCOPE) &&
    grant.resource === config.resource
  );
}

export async function authenticateMcp(
  request: Request,
  config: McpConfig,
  now: Date = new Date(),
): Promise<McpAuthResult> {
  const header = request.headers.get("authorization") ?? "";
  const token = /^Bearer +([^\s]+) *$/i.exec(header)?.[1];
  if (token === undefined) return unauthorized(config, false);

  const grant = await findGrantByAccessHash(
    hashToken(token, config.signingKey),
  );
  if (grant === null || !isUsable(grant, config, now)) {
    return unauthorized(config, true);
  }

  try {
    await touchGrant(grant.id);
  } catch {
    // "Last used" is for display; it never fails a request.
    console.error("Failed to record MCP grant use");
  }
  return { ok: true, grant };
}
