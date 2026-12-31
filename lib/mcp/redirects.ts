import type { McpProvider } from "@/lib/mcp/types";

/**
 * The only addresses a code is ever sent to. Compared as whole strings, so no
 * query, port, user part or look-alike host gets through.
 */
const EXACT: ReadonlyMap<string, McpProvider> = new Map([
  ["https://claude.ai/api/mcp/auth_callback", "claude"],
  ["https://claude.com/api/mcp/auth_callback", "claude"],
]);

/** The client kind behind an allowed redirect address; null when not allowed. */
export function providerForRedirectUri(uri: string): McpProvider | null {
  return EXACT.get(uri) ?? null;
}
