/** Settings > Profile state, worked out from the grants. Pure and client-safe. */

import {
  MCP_PROVIDERS,
  type Connection,
  type McpGrant,
} from "./types";

function latest(values: (string | null)[]): string | null {
  let best: string | null = null;
  for (const value of values) {
    if (value === null) continue;
    if (best === null || Date.parse(value) > Date.parse(best)) best = value;
  }
  return best;
}

/**
 * One entry per provider, in `MCP_PROVIDERS` order. A provider is connected
 * while any of its grants is not revoked and can still be refreshed. Last use
 * covers every grant, so reconnecting or disconnecting does not erase it.
 */
export function buildConnections(grants: McpGrant[], now: Date): Connection[] {
  return MCP_PROVIDERS.map((provider) => {
    const own = grants.filter((grant) => grant.provider === provider);
    const live = own.filter(
      (grant) =>
        grant.revokedAt === null &&
        Date.parse(grant.refreshExpiresAt) > now.getTime(),
    );
    return {
      provider,
      connected: live.length > 0,
      connected_at: latest(live.map((grant) => grant.createdAt)),
      last_used_at: latest(own.map((grant) => grant.lastUsedAt)),
    };
  });
}
