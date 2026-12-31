import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET as getActivity } from "@/app/api/agent-activity/route";
import { DELETE as disconnect } from "@/app/api/connections/[provider]/route";
import { GET as getConnections } from "@/app/api/connections/route";
import { getOwner } from "@/lib/auth/current-user";
import { mcpConfig } from "@/lib/mcp/config";
import {
  listActivity,
  listGrants,
  revokeProviderGrants,
} from "@/lib/supabase/mcp";

import { buildConnections } from "./connections";
import type { McpGrant } from "./types";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/current-user", () => ({ getOwner: vi.fn() }));
vi.mock("@/lib/mcp/config", () => ({ mcpConfig: vi.fn() }));
vi.mock("@/lib/supabase/mcp", () => ({
  listActivity: vi.fn(),
  listGrants: vi.fn(),
  revokeProviderGrants: vi.fn(),
}));

const NOW = new Date("2026-12-30T12:00:00Z");

function grant(overrides: Partial<McpGrant>): McpGrant {
  return {
    id: "g",
    clientRowId: "c",
    provider: "claude",
    accessTokenHash: "a",
    refreshTokenHash: "r",
    scopes: ["levyr:tools"],
    resource: "https://app.example/api/mcp",
    expiresAt: "2026-12-30T13:00:00Z",
    refreshExpiresAt: "2099-01-01T00:00:00Z",
    lastUsedAt: null,
    repliesReadAt: null,
    revokedAt: null,
    createdAt: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

const call = (provider: string) =>
  disconnect(new Request("https://app.example", { method: "DELETE" }), {
    params: Promise.resolve({ provider }),
  });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getOwner).mockResolvedValue({
    email: "owner@example.com",
  } as Awaited<ReturnType<typeof getOwner>>);
  vi.mocked(mcpConfig).mockReturnValue({
    issuer: "https://app.example",
    resource: "https://app.example/api/mcp",
    signingKey: "k".repeat(32),
  });
  vi.mocked(listGrants).mockResolvedValue([grant({})]);
});

describe("buildConnections", () => {
  it("lists every provider, unconnected without grants", () => {
    expect(buildConnections([], NOW)).toEqual(
      ["claude"].map((provider) => ({
        provider,
        connected: false,
        connected_at: null,
        last_used_at: null,
      })),
    );
  });

  it("ignores revoked and expired grants but keeps their last use", () => {
    const [claude] = buildConnections(
      [
        grant({ revokedAt: "2026-12-20T00:00:00Z" }),
        grant({
          refreshExpiresAt: NOW.toISOString(),
          lastUsedAt: "2026-12-29T00:00:00Z",
        }),
      ],
      NOW,
    );
    expect(claude).toEqual({
      provider: "claude",
      connected: false,
      connected_at: null,
      last_used_at: "2026-12-29T00:00:00Z",
    });
  });

  it("stays connected after the access token expires", () => {
    const [claude] = buildConnections(
      [
        grant({ expiresAt: "2026-12-01T00:00:00Z" }),
        grant({ createdAt: "2026-12-10T00:00:00Z" }),
      ],
      NOW,
    );
    expect(claude).toMatchObject({
      connected: true,
      connected_at: "2026-12-10T00:00:00Z",
    });
  });
});

describe("connection routes", () => {
  it("refuses every route without the owner", async () => {
    vi.mocked(getOwner).mockResolvedValue(null);
    for (const response of [
      await getConnections(),
      await call("claude"),
      await getActivity(),
    ]) {
      expect(response.status).toBe(401);
    }
    expect(listGrants).not.toHaveBeenCalled();
    expect(revokeProviderGrants).not.toHaveBeenCalled();
    expect(listActivity).not.toHaveBeenCalled();
  });

  it("returns the address and state, uncached", async () => {
    const response = await getConnections();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject({
      configured: true,
      address: "https://app.example/api/mcp",
      connections: [{ connected: true }],
    });
  });

  it("answers unconnected without reading when not set up", async () => {
    vi.mocked(mcpConfig).mockReturnValue(null);
    const response = await getConnections();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      configured: false,
      address: null,
      connections: [{ connected: false }],
    });
    expect(listGrants).not.toHaveBeenCalled();
  });

  it("revokes all of one provider's grants", async () => {
    vi.mocked(revokeProviderGrants).mockResolvedValue(2);
    expect(await (await call("claude")).json()).toEqual({ revoked: 2 });
    expect(revokeProviderGrants).toHaveBeenCalledWith("claude");
  });

  it("rejects an unknown provider", async () => {
    expect((await call("chatgpt")).status).toBe(404);
    expect(revokeProviderGrants).not.toHaveBeenCalled();
  });

  it("returns the newest 30 activity rows", async () => {
    vi.mocked(listActivity).mockResolvedValue([]);
    expect(await (await getActivity()).json()).toEqual({ activity: [] });
    expect(listActivity).toHaveBeenCalledWith(30);
  });
});
