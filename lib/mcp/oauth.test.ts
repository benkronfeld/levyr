import { createHash } from "node:crypto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { McpAuthorization, McpClient, McpGrant } from "./types";

vi.mock("server-only", () => ({}));

const ISSUER = "https://levyr.test";
const RESOURCE = `${ISSUER}/api/mcp`;
const KEY = "k".repeat(32);
const state = vi.hoisted(() => ({ configured: true }));
vi.mock("@/lib/mcp/config", () => ({
  mcpConfig: () =>
    state.configured
      ? {
          issuer: "https://levyr.test",
          resource: "https://levyr.test/api/mcp",
          signingKey: "k".repeat(32),
        }
      : null,
}));

type Grant = McpGrant & { previousRefreshHash: string | null };
const db = vi.hoisted(() => ({
  clients: [] as unknown[],
  authorizations: [] as unknown[],
  grants: [] as unknown[],
}));
const clients = () => db.clients as McpClient[];
const authorizations = () => db.authorizations as McpAuthorization[];
const grants = () => db.grants as Grant[];

vi.mock("@/lib/supabase/mcp", () => ({
  insertClient: async (input: object) => {
    const row = {
      ...input,
      id: `c${db.clients.length + 1}`,
      createdAt: new Date().toISOString(),
    } as McpClient;
    db.clients.push(row);
    return row;
  },
  findClient: async (id: string) =>
    clients().find((c) => c.clientId === id) ?? null,
  countClients: async (since?: Date) =>
    clients().filter((c) => !since || Date.parse(c.createdAt) >= +since).length,
  deleteUnusedClients: async () => {},
  insertAuthorization: async (input: object) => {
    const row = {
      ...input,
      id: crypto.randomUUID(),
      codeHash: null,
      usedAt: null,
    } as McpAuthorization;
    db.authorizations.push(row);
    return row;
  },
  findAuthorization: async (id: string) =>
    authorizations().find((a) => a.id === id) ?? null,
  approveAuthorization: async (id: string, hash: string, expires: Date) => {
    const row = authorizations().find((a) => a.id === id && !a.codeHash);
    if (!row) return false;
    row.codeHash = hash;
    row.expiresAt = expires.toISOString();
    return true;
  },
  deleteAuthorization: async (id: string) => {
    db.authorizations = authorizations().filter((a) => a.id !== id);
  },
  consumeCode: async (hash: string, now: Date) => {
    const row = authorizations().find(
      (a) =>
        a.codeHash === hash && !a.usedAt && Date.parse(a.expiresAt) > +now,
    );
    if (!row) return null;
    row.usedAt = now.toISOString();
    return row;
  },
  insertGrant: async (input: object) => {
    const row = {
      ...input,
      id: `g${db.grants.length + 1}`,
      revokedAt: null,
      previousRefreshHash: null,
    } as Grant;
    db.grants.push(row);
    return row;
  },
  findGrantByAccessHash: async (h: string) =>
    grants().find((g) => g.accessTokenHash === h) ?? null,
  findGrantByRefreshHash: async (h: string) =>
    grants().find((g) => g.refreshTokenHash === h) ?? null,
  findGrantByPreviousRefreshHash: async (h: string) =>
    grants().find((g) => g.previousRefreshHash === h) ?? null,
  rotateGrant: async ({
    id,
    oldRefreshHash,
    ...next
  }: {
    id: string;
    oldRefreshHash: string;
  }) => {
    const row = grants().find(
      (g) => g.id === id && g.refreshTokenHash === oldRefreshHash,
    );
    if (!row) return false;
    Object.assign(row, next, { previousRefreshHash: oldRefreshHash });
    return true;
  },
  revokeGrant: async (id: string) => {
    const row = grants().find((g) => g.id === id);
    if (row) row.revokedAt = new Date().toISOString();
  },
}));

import * as oauth from "./oauth";
import { hashToken } from "./tokens";

const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const VERIFIER = "v".repeat(43);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");

function form(
  path: string,
  body: Record<string, string>,
  headers: Record<string, string> = {},
) {
  return new Request(`${ISSUER}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      ...headers,
    },
    body: new URLSearchParams(body).toString(),
  });
}

async function registerClient(uri = CALLBACK) {
  const response = await oauth.register(
    new Request(`${ISSUER}/api/oauth/register`, {
      method: "POST",
      body: JSON.stringify({ redirect_uris: [uri], client_name: "Claude" }),
    }),
  );
  return { response, body: await response.json() };
}

function authorizeRequest(params: Record<string, string>) {
  return oauth.authorize(
    new Request(
      `${ISSUER}/api/oauth/authorize?${new URLSearchParams(params)}`,
    ),
  );
}

const baseParams = (clientId: string) => ({
  client_id: clientId,
  redirect_uri: CALLBACK,
  response_type: "code",
  code_challenge: CHALLENGE,
  code_challenge_method: "S256",
  state: "xyz",
  resource: RESOURCE,
});

const decide = (id: string, decision: string, origin = ISSUER) =>
  oauth.decideConsent(
    form("/api/oauth/consent", { request: id, decision }, { origin }),
  );

/** Registers, authorizes and allows; returns what the client would hold. */
async function obtainCode() {
  const clientId: string = (await registerClient()).body.client_id;
  const response = await authorizeRequest(baseParams(clientId));
  const id = new URL(response.headers.get("location")!).searchParams.get(
    "request",
  )!;
  const allowed = await decide(id, "allow");
  const back = new URL(allowed.headers.get("location")!);
  return { clientId, back, code: back.searchParams.get("code")! };
}

const exchange = (
  clientId: string,
  code: string,
  extra: Record<string, string> = {},
) =>
  oauth.token(
    form("/api/oauth/token", {
      grant_type: "authorization_code",
      client_id: clientId,
      code,
      redirect_uri: CALLBACK,
      code_verifier: VERIFIER,
      resource: RESOURCE,
      ...extra,
    }),
  );

const refresh = (clientId: string, token: string) =>
  oauth.token(
    form("/api/oauth/token", {
      grant_type: "refresh_token",
      client_id: clientId,
      refresh_token: token,
    }),
  );

async function connect() {
  const { clientId, code } = await obtainCode();
  const tokens = await (await exchange(clientId, code)).json();
  return { clientId, tokens };
}

const errorOf = async (response: Response) => (await response.json()).error;

beforeEach(() => {
  db.clients = [];
  db.authorizations = [];
  db.grants = [];
  state.configured = true;
});
afterEach(() => vi.useRealTimers());

describe("OAuth server", () => {
  it("answers 503 until configured", async () => {
    state.configured = false;
    expect((await oauth.protectedResourceMetadata()).status).toBe(503);
    expect((await registerClient()).response.status).toBe(503);
  });

  it("registers only allowed addresses, a few per hour", async () => {
    const refused = await registerClient("https://evil.test/cb");
    expect(refused.body.error).toBe("invalid_redirect_uri");
    for (let i = 0; i < oauth.REGISTRATIONS_PER_HOUR; i++) {
      expect((await registerClient()).response.status).toBe(201);
    }
    expect((await registerClient()).response.status).toBe(429);
  });

  it("never redirects to an address the client did not register", async () => {
    const clientId = (await registerClient()).body.client_id;
    for (const params of [
      { ...baseParams(clientId), redirect_uri: "https://evil.test/cb" },
      {
        ...baseParams(clientId),
        redirect_uri: "https://claude.com/api/mcp/auth_callback",
      },
      baseParams("unknown"),
    ]) {
      const response = await authorizeRequest(params);
      expect(response.status).toBe(400);
      expect(response.headers.get("location")).toBeNull();
    }
  });

  it.each([
    [{ code_challenge_method: "plain" }, "invalid_request"],
    [{ resource: "https://other.test/api/mcp" }, "invalid_target"],
    [{ response_type: "token" }, "unsupported_response_type"],
  ])("redirects %o as %s", async (override, error) => {
    const clientId = (await registerClient()).body.client_id;
    const response = await authorizeRequest({
      ...baseParams(clientId),
      ...override,
    });
    const back = new URL(response.headers.get("location")!);
    expect(back.origin).toBe("https://claude.ai");
    expect(back.searchParams.get("error")).toBe(error);
    expect(back.searchParams.get("iss")).toBe(ISSUER);
    expect(authorizations()).toHaveLength(0);
  });

  it("refuses consent from another origin, and lets the owner deny", async () => {
    const clientId = (await registerClient()).body.client_id;
    await authorizeRequest(baseParams(clientId));
    const id = authorizations()[0].id;
    expect((await decide(id, "allow", "https://evil.test")).status).toBe(403);
    expect(authorizations()[0].codeHash).toBeNull();

    const denied = await decide(id, "deny");
    const back = new URL(denied.headers.get("location")!);
    expect(back.searchParams.get("error")).toBe("access_denied");
    expect(back.searchParams.get("state")).toBe("xyz");
    expect(authorizations()).toHaveLength(0);
  });

  it("issues hashed tokens once per code", async () => {
    const { clientId, code, back } = await obtainCode();
    expect(back.searchParams.get("state")).toBe("xyz");
    expect(back.searchParams.get("iss")).toBe(ISSUER);

    const first = await exchange(clientId, code);
    expect(first.headers.get("cache-control")).toBe("no-store");
    const tokens = await first.json();
    expect(tokens.expires_in).toBe(3600);
    expect(grants()[0]).toMatchObject({
      provider: "claude",
      resource: RESOURCE,
      accessTokenHash: hashToken(tokens.access_token, KEY),
    });
    expect(JSON.stringify(db)).not.toContain(tokens.refresh_token);

    expect(await errorOf(await exchange(clientId, code))).toBe(
      "invalid_grant",
    );
  });

  it("refuses a wrong verifier, address or audience", async () => {
    const wrong: Record<string, string>[] = [
      { code_verifier: "w".repeat(43) },
      { redirect_uri: "https://claude.com/api/mcp/auth_callback" },
    ];
    for (const extra of wrong) {
      const { clientId, code } = await obtainCode();
      expect(await errorOf(await exchange(clientId, code, extra))).toBe(
        "invalid_grant",
      );
    }
    const { clientId, code } = await obtainCode();
    const other = { resource: "https://other.test" };
    expect(await errorOf(await exchange(clientId, code, other))).toBe(
      "invalid_target",
    );
    expect(grants()).toHaveLength(0);
  });

  it("expires codes after a minute", async () => {
    vi.useFakeTimers();
    const { clientId, code } = await obtainCode();
    vi.advanceTimersByTime(61_000);
    expect(await errorOf(await exchange(clientId, code))).toBe(
      "invalid_grant",
    );
  });

  it("rotates refresh tokens and revokes the grant on reuse", async () => {
    const { clientId, tokens } = await connect();
    const next = await (await refresh(clientId, tokens.refresh_token)).json();
    expect(next.refresh_token).not.toBe(tokens.refresh_token);
    expect(grants()[0].revokedAt).toBeNull();

    expect(
      await errorOf(await refresh(clientId, tokens.refresh_token)),
    ).toBe("invalid_grant");
    expect(grants()[0].revokedAt).not.toBeNull();
    expect(await errorOf(await refresh(clientId, next.refresh_token))).toBe(
      "invalid_grant",
    );
  });

  it("refuses an expired or foreign refresh token", async () => {
    vi.useFakeTimers();
    const { clientId, tokens } = await connect();
    const other = (await registerClient()).body.client_id;
    expect(await errorOf(await refresh(other, tokens.refresh_token))).toBe(
      "invalid_grant",
    );
    vi.advanceTimersByTime(91 * 24 * 60 * 60_000);
    expect(
      await errorOf(await refresh(clientId, tokens.refresh_token)),
    ).toBe("invalid_grant");
  });

  it("revokes on request, only for the client that holds the token", async () => {
    const { clientId, tokens } = await connect();
    const other = (await registerClient()).body.client_id;
    const revoke = (id: string) =>
      oauth.revoke(
        form("/api/oauth/revoke", {
          client_id: id,
          token: tokens.access_token,
        }),
      );
    expect((await revoke(other)).status).toBe(200);
    expect(grants()[0].revokedAt).toBeNull();
    expect((await revoke(clientId)).status).toBe(200);
    expect(grants()[0].revokedAt).not.toBeNull();
  });
});
