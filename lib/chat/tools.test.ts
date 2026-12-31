import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/chat", () => ({
  CHAT_ROW_LIMIT: 50,
  readReplySnippets: vi.fn(),
  searchChatCompanies: vi.fn(),
  searchChatContacts: vi.fn(),
}));
vi.mock("@/lib/providers/tavily", () => ({ searchTavily: vi.fn() }));
vi.mock("@/lib/supabase/leads", () => ({ getLead: vi.fn() }));
vi.mock("@/lib/supabase/dashboard", () => ({ loadDashboard: vi.fn() }));
vi.mock("@/lib/supabase/inbox", () => ({ listInboxReplies: vi.fn() }));
vi.mock("@/lib/supabase/lists", () => ({ getListTree: vi.fn() }));
vi.mock("@/lib/supabase/mailboxes", () => ({ listMailboxes: vi.fn() }));
vi.mock("@/lib/supabase/queue", () => ({ listQueue: vi.fn() }));
vi.mock("@/lib/supabase/sequences", () => ({
  listSequencesWithMetrics: vi.fn(),
}));
vi.mock("@/lib/supabase/settings", () => ({ getSettings: vi.fn() }));

import { searchTavily } from "@/lib/providers/tavily";
import { searchChatContacts } from "@/lib/supabase/chat";
import { loadDashboard } from "@/lib/supabase/dashboard";
import { getLead } from "@/lib/supabase/leads";
import { listMailboxes } from "@/lib/supabase/mailboxes";
import { listQueue } from "@/lib/supabase/queue";

import { chatTools } from "./tools";

const OPTIONS = { toolCallId: "1", messages: [], context: {} };

function contact(name: string) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    full_name: name,
    email: null,
    linkedin_url: null,
    company: null,
    job_title: null,
    location: "Boston, MA",
    priority: null,
    bio: "A bio.",
    created_at: "2026-12-01T00:00:00.000Z",
    lists: ["Founders"],
    sending_status: "not_enrolled" as const,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("chat tools", () => {
  it("offers exactly these tools", () => {
    expect(Object.keys(chatTools()).sort()).toEqual([
      "get_queue",
      "get_stats",
      "list_lists",
      "list_replies",
      "list_sequences",
      "research_contact",
      "search_companies",
      "search_contacts",
    ]);
  });

  it("reads through a repository that never writes", () => {
    const source = readFileSync(
      new URL("../supabase/chat.ts", import.meta.url),
      "utf8",
    );
    expect(source).not.toMatch(/\b(insert|update|upsert|delete|rpc)\s*\(/i);
  });

  it("drops bios from a wide search", async () => {
    vi.mocked(searchChatContacts).mockResolvedValue({
      total: 6,
      rows: Array.from({ length: 6 }, (_, index) => contact(`P${index}`)),
    });

    const result = await chatTools().search_contacts.execute!({}, OPTIONS);

    expect(result).toMatchObject({ total: 6 });
    expect(JSON.stringify(result)).not.toContain("A bio.");
  });

  it("returns at most 50 queue rows with the total", async () => {
    vi.mocked(listQueue).mockResolvedValue({
      timeZone: "America/New_York",
      rows: Array.from({ length: 60 }, (_, index) => ({
        id: `${index}`,
        enrollmentId: `e${index}`,
        leadName: "Jane Doe",
        email: "jane@acme.com",
        sequenceId: "s",
        sequenceName: "Outreach",
        stepPosition: 0,
        mailboxAddress: null,
        dueAt: "2026-12-25T15:00:00.000Z",
        status: "scheduled" as const,
        state: "scheduled" as never,
        reason: "Waiting.",
      })),
    });

    const result = (await chatTools().get_queue.execute!({}, OPTIONS)) as {
      total: number;
      emails: unknown[];
    };

    expect(result.total).toBe(60);
    expect(result.emails).toHaveLength(50);
  });

  it("does not load stats for an unknown mailbox", async () => {
    vi.mocked(listMailboxes).mockResolvedValue([]);

    const result = await chatTools().get_stats.execute!(
      { view: "week", mailbox: "nobody@acme.com" },
      OPTIONS,
    );

    expect(result).toHaveProperty("error");
    expect(loadDashboard).not.toHaveBeenCalled();
  });

  it("never searches the web for someone who is not saved", async () => {
    vi.mocked(getLead).mockResolvedValue(null);

    const result = await chatTools().research_contact.execute!(
      { contact_id: "11111111-1111-4111-8111-111111111111" },
      OPTIONS,
    );

    expect(result).toHaveProperty("error");
    expect(searchTavily).not.toHaveBeenCalled();
  });

  it("hides the text of a failed read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(searchChatContacts).mockRejectedValue(new Error("secret detail"));

    const result = await chatTools().search_contacts.execute!({}, OPTIONS);

    expect(JSON.stringify(result)).not.toContain("secret detail");
    expect(log).toHaveBeenCalledWith(
      "chat tool search_contacts failed:",
      "Error",
    );
    log.mockRestore();
  });
});
