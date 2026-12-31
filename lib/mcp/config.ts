import "server-only";

import { env } from "@/lib/env";

export interface McpConfig {
  /** The app's origin, without a trailing slash. */
  issuer: string;
  /** The MCP address, and the audience every token is bound to. */
  resource: string;
  signingKey: string;
}

/** Null until both variables are set; the endpoints then answer 503. */
export function mcpConfig(): McpConfig | null {
  const issuer = env.mcpIssuerUrl()?.replace(/\/+$/, "");
  const signingKey = env.mcpSigningKey();
  if (!issuer || signingKey === null || signingKey.length < 32) return null;
  return { issuer, resource: `${issuer}/api/mcp`, signingKey };
}
