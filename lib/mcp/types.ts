/** Shapes shared by the MCP server, its OAuth endpoints and the UI. Client-safe. */

export const MCP_PROVIDERS = ["claude"] as const;
export type McpProvider = (typeof MCP_PROVIDERS)[number];

/** The only scope: the chatbox's tool set. */
export const MCP_SCOPE = "levyr:tools";

export const ACCESS_TOKEN_TTL_MS = 60 * 60_000;
export const REFRESH_TOKEN_TTL_MS = 90 * 24 * 60 * 60_000;
/** How long the consent page stays answerable. */
export const CONSENT_TTL_MS = 10 * 60_000;
export const CODE_TTL_MS = 60_000;
/** After a connection reads a reply it can change nothing for this long. */
export const REPLY_LOCK_MS = 15 * 60_000;

export interface McpClient {
  id: string;
  /** The public `client_id` the client sends. */
  clientId: string;
  name: string | null;
  redirectUris: string[];
  createdAt: string;
}

export interface McpAuthorization {
  id: string;
  /** `mcp_clients.id`, not the public client_id. */
  clientRowId: string;
  provider: McpProvider;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  scopes: string[];
  resource: string;
  codeHash: string | null;
  expiresAt: string;
  usedAt: string | null;
}

export interface McpGrant {
  id: string;
  clientRowId: string;
  provider: McpProvider;
  accessTokenHash: string;
  refreshTokenHash: string | null;
  scopes: string[];
  resource: string;
  expiresAt: string;
  refreshExpiresAt: string;
  lastUsedAt: string | null;
  repliesReadAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export type AgentOutcome = "ok" | "refused" | "error";

export interface AgentActivity {
  id: string;
  provider: McpProvider;
  tool: string;
  outcome: AgentOutcome;
  summary: string | null;
  occurred_at: string;
}

/** `GET /api/connections`. */
export interface Connection {
  provider: McpProvider;
  connected: boolean;
  connected_at: string | null;
  last_used_at: string | null;
}

export interface ConnectionsResponse {
  /** False until the MCP variables are set. */
  configured: boolean;
  /** The address to paste into the client; null when not configured. */
  address: string | null;
  /** Always one per provider, in `MCP_PROVIDERS` order. */
  connections: Connection[];
}

/** `GET /api/agent-activity`, newest first. */
export interface AgentActivityResponse {
  activity: AgentActivity[];
}

/** `DELETE /api/connections/:provider`. */
export interface DisconnectResponse {
  revoked: number;
}
