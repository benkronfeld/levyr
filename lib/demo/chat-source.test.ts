import { asSchema } from "ai";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { DemoChatOp } from "./types";

import {
  demoTools,
  HISTORY_BYTES,
  TOOL_DEFINITION_BYTES,
  TOOL_RESULT_BYTES,
  trimTurns,
} from "./chat-service";
import {
  buildChatSnapshot,
  chatSnapshotSchema,
  snapshotSource,
  type ChatSnapshot,
} from "./chat-source";
import { seedDemoState } from "./fixtures";

const NOW = new Date("2026-12-23T17:00:00Z");
const AGO = "2026-12-22T15:00:00.000Z";
const OPTIONS = { toolCallId: "1", messages: [], context: {} };

const lead = (id: string, name: string, location: string | null) => ({
  id,
  full_name: name,
  email: `${id}@example.com`,
  linkedin_url: null,
  company: "Acme",
  job_title: "Founder",
  location,
  priority: null,
  bio: null,
  created_at: AGO,
  list_ids: ["list"],
});

const message = (id: string, status: "sent" | "scheduled", position = 0) => ({
  id,
  enrollment_id: "e1",
  sequence_id: "s1",
  step_position: position,
  mailbox_id: "m1",
  to_email: "jane@example.com",
  status,
  scheduled_at: status === "sent" ? AGO : "2026-12-28T15:00:00.000Z",
  sent_at: status === "sent" ? AGO : null,
  thread_id: "t1",
  error: null,
});

function snapshot(): ChatSnapshot {
  return chatSnapshotSchema.parse({
    ...buildChatSnapshot(seedDemoState(NOW)),
    timeZone: "America/New_York",
    folders: [],
    lists: [
      {
        id: "list",
        name: "Founders",
        type: "leads",
        folder_id: null,
        position: 0,
      },
    ],
    leads: [lead("jane", "Jane Doe", "Boston, MA"), lead("bo", "Bo", null)],
    companies: [],
    mailboxes: [
      {
        id: "m1",
        address: "me@example.com",
        status: "active",
        daily_cap: 50,
        next_send_not_before: null,
      },
    ],
    sequences: [
      {
        id: "s1",
        name: "Intro",
        status: "active",
        paused_at: null,
        launched_at: AGO,
        created_at: AGO,
        mailbox_id: "m1",
        timezone: "America/New_York",
        window_days: [1, 2, 3, 4, 5],
        window_start: "09:00",
        window_end: "17:00",
      },
    ],
    enrollments: [
      { id: "e1", sequence_id: "s1", lead_id: "jane", status: "active" },
    ],
    messages: [message("a", "sent"), message("b", "scheduled", 1)],
    events: [
      {
        id: "r1",
        enrollment_id: "e1",
        message_id: "a",
        type: "reply",
        occurred_at: AGO,
        snippet: "Happy to chat.",
      },
    ],
    threadReads: [],
    threadHidden: [],
  });
}

describe("snapshot data source", () => {
  it("searches contacts by filter and list, with their status", async () => {
    const source = snapshotSource(snapshot(), NOW);
    const found = await source.searchContacts({
      location: "boston",
      list: "found",
    });
    expect(found.total).toBe(1);
    expect(found.rows[0]).toMatchObject({
      full_name: "Jane Doe",
      lists: ["Founders"],
      sending_status: "active",
    });
    const unknown = await source.searchContacts({ list: "nope" });
    expect(unknown).toMatchObject({ total: 0 });
    expect(unknown.note).toContain("Founders");
  });

  it("reads the queue, sequences, replies and stats", async () => {
    const source = snapshotSource(snapshot(), NOW);
    const queue = await source.listQueue();
    expect(queue.rows).toMatchObject([
      { id: "b", state: "upcoming", leadName: "Jane Doe" },
    ]);
    const [sequence] = await source.listSequences();
    expect(sequence.metrics).toMatchObject({ sent: 1, scheduled: 1 });
    expect(sequence.current_state.kind).toBe("next_follow_up");
    expect(await source.listReplies()).toMatchObject([
      { senderName: "Jane Doe", unread: true },
    ]);
    const stats = await source.loadDashboard({ view: "week", mailboxId: null });
    expect(stats.period).toMatchObject({
      contactsAdded: 2,
      sent: 1,
      replied: 1,
    });
    expect(stats.current).toMatchObject({ activeSequences: 1, queued: 1 });
  });

  it("accepts the snapshot of the seeded demo", () => {
    const built = buildChatSnapshot(seedDemoState(NOW));
    expect(chatSnapshotSchema.safeParse(built).error).toBeUndefined();
    expect(Buffer.byteLength(JSON.stringify(built))).toBeLessThan(600_000);
  });

  it("rejects extra fields and oversized text", () => {
    const base = snapshot();
    expect(
      chatSnapshotSchema.safeParse({ ...base, extra: 1 }).success,
    ).toBe(false);
    const long = { ...base.leads[0], full_name: "x".repeat(201) };
    expect(
      chatSnapshotSchema.safeParse({ ...base, leads: [long] }).success,
    ).toBe(false);
  });
});

describe("demo tools", () => {
  it("offers the app's own tools", () => {
    expect(Object.keys(demoTools(snapshot())).sort()).toEqual([
      "create_list",
      "create_template",
      "get_queue",
      "get_stats",
      "list_lists",
      "list_replies",
      "list_sequences",
      "organize_contacts",
      "pause_sequence",
      "research_contact",
      "search_companies",
      "search_contacts",
      "tag_companies",
    ]);
  });

  it("changes nothing once replies were read", async () => {
    const ops: DemoChatOp[] = [];
    const tools = demoTools(snapshot(), { actions: [] }, ops);
    await tools.list_replies.execute!({}, OPTIONS);
    const result = await tools.create_list.execute!(
      { name: "New", type: "contacts" },
      OPTIONS,
    );
    expect(result).toHaveProperty("error");
    expect(ops).toEqual([]);
  });

  it("caps the searches one question can ask for at once", async () => {
    const tools = demoTools(snapshot());
    const ask = () =>
      tools.research_contact.execute!(
        { contact_id: "00000000-0000-4000-8000-000000000000" },
        OPTIONS,
      );
    const results = await Promise.all(Array.from({ length: 7 }, ask));
    expect(results.filter((r) => JSON.stringify(r).includes("most research")))
      .toHaveLength(1);
  });

  it("keeps the tool definitions within their allowance", async () => {
    const definitions = await Promise.all(
      Object.entries(demoTools(snapshot())).map(async ([name, t]) => ({
        type: "function",
        function: {
          name,
          description: t.description,
          parameters: await asSchema(t.inputSchema).jsonSchema,
        },
      })),
    );
    expect(Buffer.byteLength(JSON.stringify(definitions))).toBeLessThan(
      TOOL_DEFINITION_BYTES,
    );
  });

  it("stops returning data past the result budget", async () => {
    const data = snapshot();
    data.leads = Array.from({ length: 50 }, (_, index) => ({
      ...lead(`p${index}`, `Person ${index}`, "Boston, MA"),
      job_title: "g".repeat(200),
    }));
    const tools = demoTools(data);
    const results = [];
    for (let call = 0; call < 3; call += 1) {
      results.push(await tools.search_contacts.execute!({}, OPTIONS));
    }
    expect(results[2]).toHaveProperty("error");
    expect(
      Buffer.byteLength(JSON.stringify(results)),
    ).toBeLessThan(TOOL_RESULT_BYTES + 500);
  });

  it("drops old turns but never the question", () => {
    const big = "x".repeat(HISTORY_BYTES);
    expect(
      trimTurns([
        { role: "user", content: "old" },
        { role: "assistant", content: big },
        { role: "user", content: "new" },
      ]),
    ).toEqual([{ role: "user", content: "new" }]);
  });
});
