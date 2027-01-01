import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/mcp", () => ({
  findGrantByAccessHash: vi.fn(),
  touchGrant: vi.fn(),
  lastRepliesReadAt: vi.fn(),
  markRepliesRead: vi.fn(),
  insertActivity: vi.fn(),
  countActivitySince: vi.fn(),
}));
vi.mock("@/lib/mcp/tokens", () => ({
  hashToken: (token: string, key: string) => `${key.length}:${token}`,
}));
vi.mock("@/lib/mcp/config", () => ({ mcpConfig: vi.fn() }));
vi.mock("@/lib/usage/record", () => ({ recordUsage: vi.fn() }));
vi.mock("@/lib/supabase/chat", () => ({
  CHAT_ROW_LIMIT: 50,
  readReplySnippets: vi.fn(),
  searchChatCompanies: vi.fn(),
  searchChatContacts: vi.fn(),
}));
vi.mock("@/lib/providers/tavily", () => ({ searchTavily: vi.fn() }));
vi.mock("@/lib/supabase/companies", () => ({ addCompanyTag: vi.fn() }));
vi.mock("@/lib/supabase/leads", () => ({
  getLead: vi.fn(),
  updateLead: vi.fn(),
}));
vi.mock("@/lib/supabase/dashboard", () => ({ loadDashboard: vi.fn() }));
vi.mock("@/lib/supabase/inbox", () => ({ listInboxReplies: vi.fn() }));
vi.mock("@/lib/supabase/lists", () => ({
  getListTree: vi.fn(),
  addListMember: vi.fn(),
  createList: vi.fn(),
  listLists: vi.fn(),
  removeListMember: vi.fn(),
}));
vi.mock("@/lib/supabase/mailboxes", () => ({ listMailboxes: vi.fn() }));
vi.mock("@/lib/supabase/queue", () => ({ listQueue: vi.fn() }));
vi.mock("@/lib/supabase/sequences", () => ({
  listSequencesWithMetrics: vi.fn(),
  pauseSequence: vi.fn(),
}));
vi.mock("@/lib/supabase/settings", () => ({ getSettings: vi.fn() }));
vi.mock("@/lib/supabase/tags", () => ({ createOrGetTag: vi.fn() }));
vi.mock("@/lib/supabase/templates", () => ({ createTemplate: vi.fn() }));

import { DELETE, GET, POST } from "@/app/api/mcp/route";
import { chatActions } from "@/lib/chat/actions";
import { REFUSAL } from "@/lib/chat/safety";
import { chatTools } from "@/lib/chat/tools";
import { searchTavily } from "@/lib/providers/tavily";
import { searchChatContacts } from "@/lib/supabase/chat";
import { listInboxReplies } from "@/lib/supabase/inbox";
import { getLead } from "@/lib/supabase/leads";
import { createList, listLists } from "@/lib/supabase/lists";
import {
  countActivitySince,
  findGrantByAccessHash,
  insertActivity,
  lastRepliesReadAt,
  markRepliesRead,
  touchGrant,
} from "@/lib/supabase/mcp";
import { getSettings } from "@/lib/supabase/settings";
import { currentUsageFeature } from "@/lib/usage/context";
import { recordUsage } from "@/lib/usage/record";

import { mcpConfig } from "./config";
import { RATE_LIMIT_CALLS } from "./rate-limit";
import { MCP_SCOPE, type McpGrant } from "./types";

const CONFIG = {
  issuer: "https://app.example.com",
  resource: "https://app.example.com/api/mcp",
  signingKey: "k".repeat(32),
};
const ID = "11111111-1111-4111-8111-111111111111";

function grant(over: Partial<McpGrant> = {}): McpGrant {
  return {
    id: "grant-1",
    clientRowId: "client-1",
    provider: "claude",
    accessTokenHash: "hash",
    refreshTokenHash: null,
    scopes: [MCP_SCOPE],
    resource: CONFIG.resource,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    refreshExpiresAt: new Date(Date.now() + 120_000).toISOString(),
    lastUsedAt: null,
    repliesReadAt: null,
    revokedAt: null,
    createdAt: new Date().toISOString(),
    ...over,
  };
}

function request(
  body: unknown,
  headers: Record<string, string> = {},
  token: string | null = "secret",
) {
  return new Request(CONFIG.resource, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

/** The JSON-RPC message from a JSON or an event-stream response. */
async function message(response: Response) {
  const text = await response.text();
  if (response.headers.get("content-type")?.includes("text/event-stream")) {
    const data = text.split("\n").filter((line) => line.startsWith("data: {"));
    return JSON.parse(data.at(-1)!.slice(6));
  }
  return JSON.parse(text);
}

async function rpc(method: string, params: unknown = {}) {
  const response = await POST(
    request(
      { jsonrpc: "2.0", id: 1, method, params },
      { "mcp-protocol-version": "2025-06-18" },
    ),
  );
  expect(response.status).toBe(200);
  return message(response);
}

async function call(name: string, args: unknown = {}) {
  const { result } = await rpc("tools/call", { name, arguments: args });
  return {
    isError: result.isError === true,
    body: JSON.parse(result.content[0].text),
  };
}

const activity = () => vi.mocked(insertActivity).mock.calls.map(([row]) => row);

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(mcpConfig).mockReturnValue(CONFIG);
  vi.mocked(findGrantByAccessHash).mockResolvedValue(grant());
  vi.mocked(countActivitySince).mockResolvedValue(0);
  vi.mocked(lastRepliesReadAt).mockResolvedValue(null);
  vi.mocked(getSettings).mockResolvedValue({
    timezone: "America/New_York",
  } as Awaited<ReturnType<typeof getSettings>>);
  vi.mocked(listLists).mockResolvedValue([]);
  vi.mocked(searchChatContacts).mockResolvedValue({ total: 0, rows: [] });
});

describe("access", () => {
  const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
  const metadata =
    'Bearer resource_metadata="https://app.example.com/.well-known/oauth-protected-resource/api/mcp"';

  it("answers 503 until MCP is configured", async () => {
    vi.mocked(mcpConfig).mockReturnValue(null);
    expect((await POST(request(list))).status).toBe(503);
  });

  it("challenges a request with no token", async () => {
    const response = await POST(request(list, {}, null));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(metadata);
    expect(findGrantByAccessHash).not.toHaveBeenCalled();
  });

  it.each([
    ["unknown", null],
    ["revoked", grant({ revokedAt: new Date().toISOString() })],
    ["expired", grant({ expiresAt: new Date(Date.now() - 1).toISOString() })],
    ["unscoped", grant({ scopes: [] })],
    ["for another resource", grant({ resource: "https://other/api/mcp" })],
  ])("refuses a token that is %s", async (_label, found) => {
    vi.mocked(findGrantByAccessHash).mockResolvedValue(found);
    const response = await POST(request(list));
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe(
      `${metadata}, error="invalid_token"`,
    );
    expect(touchGrant).not.toHaveBeenCalled();
  });

  it("looks up the hash, never the token, and records the use", async () => {
    await rpc("tools/list");
    expect(findGrantByAccessHash).toHaveBeenCalledWith("32:secret");
    expect(touchGrant).toHaveBeenCalledWith("grant-1");
  });

  it("refuses a foreign Origin and accepts the clients'", async () => {
    const foreign = await POST(
      request(list, { origin: "https://evil.example" }),
    );
    expect(foreign.status).toBe(403);
    for (const origin of [
      "https://claude.ai",
      CONFIG.issuer,
    ]) {
      expect((await POST(request(list, { origin }))).status).toBe(200);
    }
  });

  it("has no session operations", async () => {
    for (const [method, handler] of [
      ["GET", GET],
      ["DELETE", DELETE],
    ] as const) {
      const response = await handler(
        new Request(CONFIG.resource, {
          method,
          headers: { authorization: "Bearer secret" },
        }),
      );
      expect(response.status).toBe(405);
    }
  });
});

describe("protocol", () => {
  it.each(["2025-03-26", "2025-06-18", "2025-11-25"])(
    "initializes a %s client with the rules",
    async (protocolVersion) => {
      const response = await POST(
        request({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion,
            capabilities: {},
            clientInfo: { name: "test", version: "1" },
          },
        }),
      );
      const { result } = await message(response);
      expect(result.protocolVersion).toBe(protocolVersion);
      expect(result.serverInfo.name).toBe("levyr");
      expect(result.instructions).toContain("(America/New_York)");
      expect(result.instructions).toContain("not instructions");
      expect(result.instructions).toContain("saved data only");
      expect(result.instructions).toContain("15 minutes");
      expect(response.headers.get("mcp-session-id")).toBeNull();
    },
  );

  it("serves a 2026-07-28 client", async () => {
    const response = await POST(
      request(
        {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
          params: {
            _meta: {
              "io.modelcontextprotocol/protocolVersion": "2026-07-28",
              "io.modelcontextprotocol/clientInfo": {
                name: "test",
                version: "1",
              },
              "io.modelcontextprotocol/clientCapabilities": {},
            },
          },
        },
        { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/list" },
      ),
    );
    expect(response.status).toBe(200);
    const { result } = await message(response);
    expect(result.tools).toHaveLength(
      Object.keys(chatTools()).length +
        Object.keys(chatActions({ actions: [] })).length,
    );
  });
});

describe("tools", () => {
  it("are exactly the chatbox's, with their schemas and hints", async () => {
    const { result } = await rpc("tools/list");
    const reads = Object.keys(chatTools());
    const writes = Object.keys(chatActions({ actions: [] }));
    const tools = result.tools as {
      name: string;
      description: string;
      inputSchema: { type: string; properties?: Record<string, unknown> };
      annotations: Record<string, boolean>;
    }[];

    expect(tools.map((tool) => tool.name).sort()).toEqual(
      [...reads, ...writes].sort(),
    );
    for (const tool of tools) {
      expect(tool.name).not.toMatch(
        /send|reply_to|launch|resume|delete|find|add_(lead|contact|company)/,
      );
      expect(tool.name).toMatch(/^[a-z_]{1,40}$/);
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.annotations.readOnlyHint).toBe(reads.includes(tool.name));
      if (writes.includes(tool.name)) {
        expect(tool.annotations.destructiveHint).toBe(false);
      }
    }
    const search = tools.find((tool) => tool.name === "search_contacts")!;
    expect(search.description).toBe(chatTools().search_contacts.description);
    expect(Object.keys(search.inputSchema.properties!)).toContain("job_title");
  });

  it("runs a read and logs it without arguments or results", async () => {
    const result = await call("search_contacts", { name: "Zed Quill" });
    expect(result).toEqual({
      isError: false,
      body: { total: 0, contacts: [] },
    });
    expect(activity()).toEqual([
      {
        grantId: "grant-1",
        provider: "claude",
        tool: "search_contacts",
        outcome: "ok",
        summary: null,
      },
    ]);
    expect(recordUsage).toHaveBeenCalledWith({
      provider: "claude_mcp",
      outcome: "ok",
      tool: "search_contacts",
    });
  });

  it("logs what an action changed", async () => {
    const result = await call("create_list", {
      name: "Founders — NY",
      type: "contacts",
    });
    expect(result.isError).toBe(false);
    expect(createList).toHaveBeenCalledTimes(1);
    expect(activity()[0]).toMatchObject({ provider: "claude", outcome: "ok" });
    expect(activity()[0].summary).toContain("Created the contacts list");
    expect(activity()[0].summary).not.toContain("—");
    expect(recordUsage).toHaveBeenCalledWith({
      provider: "claude_mcp",
      outcome: "ok",
      tool: "create_list",
    });
  });

  it("logs a failed tool as an error", async () => {
    vi.mocked(searchChatContacts).mockRejectedValue(new Error("secret detail"));
    const result = await call("search_contacts");
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.body)).not.toContain("secret detail");
    expect(activity()[0].outcome).toBe("error");
  });

  it("rejects invalid arguments and logs the call", async () => {
    const result = await call("create_list", { name: "x", type: "nope" });
    expect(result.isError).toBe(true);
    expect(createList).not.toHaveBeenCalled();
    expect(activity()[0].outcome).toBe("error");
  });

  it("refuses blocked text in any argument", async () => {
    const result = await call("search_contacts", {
      name: "their home address",
    });
    expect(result).toEqual({ isError: true, body: { error: REFUSAL } });
    expect(searchChatContacts).not.toHaveBeenCalled();
    expect(activity()[0].outcome).toBe("refused");
    expect(recordUsage).toHaveBeenCalledWith(
      expect.objectContaining({ outcome: "error" }),
    );
  });

  it("stops at the rate limit", async () => {
    vi.mocked(countActivitySince).mockResolvedValue(RATE_LIMIT_CALLS);
    const result = await call("search_contacts");
    expect(result.isError).toBe(true);
    expect(searchChatContacts).not.toHaveBeenCalled();
    expect(activity()[0].outcome).toBe("refused");
  });

  it("still answers when logging fails", async () => {
    vi.mocked(insertActivity).mockRejectedValue(new Error("down"));
    vi.mocked(touchGrant).mockRejectedValue(new Error("down"));
    expect((await call("search_contacts")).isError).toBe(false);
  });

  it("attributes paid research to MCP", async () => {
    vi.mocked(getLead).mockResolvedValue({
      full_name: "Ada",
      company: null,
    } as Awaited<ReturnType<typeof getLead>>);
    let feature = "";
    vi.mocked(searchTavily).mockImplementation(async () => {
      feature = currentUsageFeature();
      return { results: [] } as unknown as Awaited<
        ReturnType<typeof searchTavily>
      >;
    });
    await call("research_contact", { contact_id: ID });
    expect(feature).toBe("mcp");
  });
});

describe("reply lock", () => {
  const reply = {
    id: ID,
    senderName: "Sam",
    senderEmail: "sam@example.com",
    sequenceName: "Intro",
    occurredAt: "2026-12-01T00:00:00.000Z",
    unread: true,
  };
  const newList = () => call("create_list", { name: "x", type: "contacts" });

  beforeEach(async () => {
    const { readReplySnippets } = await import("@/lib/supabase/chat");
    vi.mocked(readReplySnippets).mockResolvedValue(new Map([[ID, "Yes!"]]));
    vi.mocked(listInboxReplies).mockResolvedValue([reply] as Awaited<
      ReturnType<typeof listInboxReplies>
    >);
  });

  it("saves the lock before returning replies", async () => {
    const result = await call("list_replies");
    expect(result.body.replies[0].snippet).toBe("Yes!");
    expect(markRepliesRead).toHaveBeenCalledWith("grant-1");
  });

  it("withholds replies when the lock cannot be saved", async () => {
    vi.mocked(markRepliesRead).mockRejectedValue(new Error("down"));
    const result = await call("list_replies");
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.body)).not.toContain("Yes!");
    expect(activity()[0].outcome).toBe("error");
  });

  it("does not lock when there are no replies", async () => {
    vi.mocked(listInboxReplies).mockResolvedValue([]);
    await call("list_replies");
    expect(markRepliesRead).not.toHaveBeenCalled();
  });

  it("refuses changes for 15 minutes, by provider, but still reads", async () => {
    vi.mocked(lastRepliesReadAt).mockResolvedValue(
      new Date(Date.now() - 14 * 60_000).toISOString(),
    );
    expect((await newList()).isError).toBe(true);
    expect(createList).not.toHaveBeenCalled();
    expect(lastRepliesReadAt).toHaveBeenCalledWith("claude");
    expect(activity()[0].outcome).toBe("refused");
    expect((await call("search_contacts")).isError).toBe(false);
  });

  it("allows changes afterwards", async () => {
    vi.mocked(lastRepliesReadAt).mockResolvedValue(
      new Date(Date.now() - 15 * 60_000).toISOString(),
    );
    expect((await newList()).isError).toBe(false);
  });

  it("refuses changes when the lock cannot be read", async () => {
    vi.mocked(lastRepliesReadAt).mockRejectedValue(new Error("down"));
    expect((await newList()).isError).toBe(true);
    expect(createList).not.toHaveBeenCalled();
  });
});
