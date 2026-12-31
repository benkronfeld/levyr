import "server-only";

import { supabaseAdmin } from "@/lib/supabase/admin";
import type {
  AgentActivity,
  AgentOutcome,
  McpAuthorization,
  McpClient,
  McpGrant,
  McpProvider,
} from "@/lib/mcp/types";

/**
 * The MCP tables. These signatures are the contract between the OAuth routes,
 * the MCP endpoint and Settings > Profile.
 */

interface ClientDbRow {
  id: string;
  client_id: string;
  name: string | null;
  redirect_uris: string[];
  created_at: string;
}

interface AuthorizationDbRow {
  id: string;
  client_id: string;
  provider: McpProvider;
  redirect_uri: string;
  state: string | null;
  code_challenge: string;
  scopes: string[];
  resource: string;
  code_hash: string | null;
  expires_at: string;
  used_at: string | null;
}

interface GrantDbRow {
  id: string;
  client_id: string;
  provider: McpProvider;
  access_token_hash: string;
  refresh_token_hash: string | null;
  scopes: string[];
  resource: string;
  expires_at: string;
  refresh_expires_at: string;
  last_used_at: string | null;
  replies_read_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

function check(operation: string, error: { message: string } | null): void {
  if (error) throw repositoryError(operation, error.message);
}

function toClient(row: ClientDbRow): McpClient {
  return {
    id: row.id,
    clientId: row.client_id,
    name: row.name,
    redirectUris: row.redirect_uris,
    createdAt: row.created_at,
  };
}

function toAuthorization(row: AuthorizationDbRow): McpAuthorization {
  return {
    id: row.id,
    clientRowId: row.client_id,
    provider: row.provider,
    redirectUri: row.redirect_uri,
    state: row.state,
    codeChallenge: row.code_challenge,
    scopes: row.scopes,
    resource: row.resource,
    codeHash: row.code_hash,
    expiresAt: row.expires_at,
    usedAt: row.used_at,
  };
}

function toGrant(row: GrantDbRow): McpGrant {
  return {
    id: row.id,
    clientRowId: row.client_id,
    provider: row.provider,
    accessTokenHash: row.access_token_hash,
    refreshTokenHash: row.refresh_token_hash,
    scopes: row.scopes,
    resource: row.resource,
    expiresAt: row.expires_at,
    refreshExpiresAt: row.refresh_expires_at,
    lastUsedAt: row.last_used_at,
    repliesReadAt: row.replies_read_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

export async function insertClient(input: {
  clientId: string;
  name: string | null;
  redirectUris: string[];
}): Promise<McpClient> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_clients")
    .insert({
      client_id: input.clientId,
      name: input.name,
      redirect_uris: input.redirectUris,
    })
    .select()
    .single();
  check("insertClient", error);
  return toClient(data as ClientDbRow);
}

async function selectClient(
  column: "id" | "client_id",
  value: string,
): Promise<McpClient | null> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_clients")
    .select()
    .eq(column, value)
    .maybeSingle();
  check("findClient", error);
  return data ? toClient(data as ClientDbRow) : null;
}

export async function findClient(clientId: string): Promise<McpClient | null> {
  return selectClient("client_id", clientId);
}

export async function findClientById(id: string): Promise<McpClient | null> {
  return selectClient("id", id);
}

export async function countClients(since?: Date): Promise<number> {
  let query = supabaseAdmin()
    .from("mcp_clients")
    .select("id", { count: "exact", head: true });
  if (since) query = query.gte("created_at", since.toISOString());
  const { count, error } = await query;
  check("countClients", error);
  return count ?? 0;
}

/** Removes clients registered before `before` that never got a grant. */
export async function deleteUnusedClients(before: Date): Promise<void> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_clients")
    .select("id, mcp_grants(id)")
    .lt("created_at", before.toISOString());
  check("deleteUnusedClients", error);

  const unused = ((data ?? []) as { id: string; mcp_grants: unknown[] }[])
    .filter((row) => row.mcp_grants.length === 0)
    .map((row) => row.id);
  if (unused.length === 0) return;

  const removed = await supabaseAdmin()
    .from("mcp_clients")
    .delete()
    .in("id", unused);
  check("deleteUnusedClients", removed.error);
}

export async function insertAuthorization(
  input: Omit<McpAuthorization, "id" | "codeHash" | "usedAt">,
): Promise<McpAuthorization> {
  // Anyone can start a request, so dead ones are cleared as new ones arrive.
  const swept = await supabaseAdmin()
    .from("mcp_authorizations")
    .delete()
    .lt("expires_at", new Date().toISOString());
  check("insertAuthorization", swept.error);

  const { data, error } = await supabaseAdmin()
    .from("mcp_authorizations")
    .insert({
      client_id: input.clientRowId,
      provider: input.provider,
      redirect_uri: input.redirectUri,
      state: input.state,
      code_challenge: input.codeChallenge,
      scopes: input.scopes,
      resource: input.resource,
      expires_at: input.expiresAt,
    })
    .select()
    .single();
  check("insertAuthorization", error);
  return toAuthorization(data as AuthorizationDbRow);
}

export async function findAuthorization(
  id: string,
): Promise<McpAuthorization | null> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_authorizations")
    .select()
    .eq("id", id)
    .maybeSingle();
  check("findAuthorization", error);
  return data ? toAuthorization(data as AuthorizationDbRow) : null;
}

/** Attaches the code once; false when the request was already answered. */
export async function approveAuthorization(
  id: string,
  codeHash: string,
  expiresAt: Date,
): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_authorizations")
    .update({ code_hash: codeHash, expires_at: expiresAt.toISOString() })
    .eq("id", id)
    .is("code_hash", null)
    .is("used_at", null)
    .gt("expires_at", new Date().toISOString())
    .select("id");
  check("approveAuthorization", error);
  return (data?.length ?? 0) > 0;
}

export async function deleteAuthorization(id: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("mcp_authorizations")
    .delete()
    .eq("id", id);
  check("deleteAuthorization", error);
}

/** Atomically marks an unused, unexpired code used and returns it. */
export async function consumeCode(
  codeHash: string,
  now: Date,
): Promise<McpAuthorization | null> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_authorizations")
    .update({ used_at: now.toISOString() })
    .eq("code_hash", codeHash)
    .is("used_at", null)
    .gt("expires_at", now.toISOString())
    .select()
    .maybeSingle();
  check("consumeCode", error);
  return data ? toAuthorization(data as AuthorizationDbRow) : null;
}

export async function insertGrant(input: {
  clientRowId: string;
  provider: McpProvider;
  accessTokenHash: string;
  refreshTokenHash: string;
  scopes: string[];
  resource: string;
  expiresAt: string;
  refreshExpiresAt: string;
}): Promise<McpGrant> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_grants")
    .insert({
      client_id: input.clientRowId,
      provider: input.provider,
      access_token_hash: input.accessTokenHash,
      refresh_token_hash: input.refreshTokenHash,
      scopes: input.scopes,
      resource: input.resource,
      expires_at: input.expiresAt,
      refresh_expires_at: input.refreshExpiresAt,
    })
    .select()
    .single();
  check("insertGrant", error);
  return toGrant(data as GrantDbRow);
}

/** Revoked and expired grants are returned too; the caller decides. */
async function selectGrant(
  column:
    | "access_token_hash"
    | "refresh_token_hash"
    | "previous_refresh_hash",
  hash: string,
): Promise<McpGrant | null> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_grants")
    .select()
    .eq(column, hash)
    .maybeSingle();
  check("findGrant", error);
  return data ? toGrant(data as GrantDbRow) : null;
}

export async function findGrantByAccessHash(
  hash: string,
): Promise<McpGrant | null> {
  return selectGrant("access_token_hash", hash);
}

export async function findGrantByRefreshHash(
  hash: string,
): Promise<McpGrant | null> {
  return selectGrant("refresh_token_hash", hash);
}

export async function findGrantByPreviousRefreshHash(
  hash: string,
): Promise<McpGrant | null> {
  return selectGrant("previous_refresh_hash", hash);
}

/** Compare-and-swap on the old refresh hash; false when it already moved. */
export async function rotateGrant(input: {
  id: string;
  oldRefreshHash: string;
  accessTokenHash: string;
  refreshTokenHash: string;
  expiresAt: string;
  refreshExpiresAt: string;
}): Promise<boolean> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_grants")
    .update({
      access_token_hash: input.accessTokenHash,
      refresh_token_hash: input.refreshTokenHash,
      previous_refresh_hash: input.oldRefreshHash,
      expires_at: input.expiresAt,
      refresh_expires_at: input.refreshExpiresAt,
    })
    .eq("id", input.id)
    .eq("refresh_token_hash", input.oldRefreshHash)
    .is("revoked_at", null)
    .select("id");
  check("rotateGrant", error);
  return (data?.length ?? 0) > 0;
}

export async function revokeGrant(id: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("mcp_grants")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .is("revoked_at", null);
  check("revokeGrant", error);
}

/** Revokes every grant of a client kind and drops its pending codes. */
export async function revokeProviderGrants(
  provider: McpProvider,
): Promise<number> {
  // Codes first, so none can become a grant after the revocation.
  const pending = await supabaseAdmin()
    .from("mcp_authorizations")
    .delete()
    .eq("provider", provider);
  check("revokeProviderGrants", pending.error);

  const { data, error } = await supabaseAdmin()
    .from("mcp_grants")
    .update({ revoked_at: new Date().toISOString() })
    .eq("provider", provider)
    .is("revoked_at", null)
    .select("id");
  check("revokeProviderGrants", error);
  return data?.length ?? 0;
}

export async function touchGrant(id: string): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("mcp_grants")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", id);
  check("touchGrant", error);
}

/** Every grant, revoked ones included, newest first. */
export async function listGrants(): Promise<McpGrant[]> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_grants")
    .select()
    .order("created_at", { ascending: false });
  check("listGrants", error);
  return ((data ?? []) as GrantDbRow[]).map(toGrant);
}

/** The latest reply read by any grant of the provider, revoked ones included. */
export async function lastRepliesReadAt(
  provider: McpProvider,
): Promise<string | null> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_grants")
    .select("replies_read_at")
    .eq("provider", provider)
    .not("replies_read_at", "is", null)
    .order("replies_read_at", { ascending: false })
    .limit(1);
  check("lastRepliesReadAt", error);
  return (data?.[0]?.replies_read_at as string | undefined) ?? null;
}

/** Throws when nothing was saved: the replies must then be withheld. */
export async function markRepliesRead(grantId: string): Promise<void> {
  const { data, error } = await supabaseAdmin()
    .from("mcp_grants")
    .update({ replies_read_at: new Date().toISOString() })
    .eq("id", grantId)
    .select("id");
  check("markRepliesRead", error);
  if (!data?.length) {
    throw repositoryError("markRepliesRead", "grant not found");
  }
}

export async function insertActivity(input: {
  grantId: string;
  provider: McpProvider;
  tool: string;
  outcome: AgentOutcome;
  summary: string | null;
}): Promise<void> {
  const { error } = await supabaseAdmin()
    .from("agent_activity")
    .insert({
      grant_id: input.grantId,
      provider: input.provider,
      tool: input.tool,
      outcome: input.outcome,
      summary: input.summary?.slice(0, 500) ?? null,
    });
  check("insertActivity", error);
}

export async function countActivitySince(
  provider: McpProvider,
  since: Date,
): Promise<number> {
  const { count, error } = await supabaseAdmin()
    .from("agent_activity")
    .select("id", { count: "exact", head: true })
    .eq("provider", provider)
    .gte("occurred_at", since.toISOString());
  check("countActivitySince", error);
  return count ?? 0;
}

export async function listActivity(limit: number): Promise<AgentActivity[]> {
  const { data, error } = await supabaseAdmin()
    .from("agent_activity")
    .select("id, provider, tool, outcome, summary, occurred_at")
    .order("occurred_at", { ascending: false })
    .limit(limit);
  check("listActivity", error);
  return (data ?? []) as AgentActivity[];
}
