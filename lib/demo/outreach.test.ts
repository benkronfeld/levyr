import { beforeEach, describe, expect, it } from "vitest";

import { threadIdSchema } from "@/lib/inbox/schema";
import { sequenceStepsSchema } from "@/lib/sequences/schema";

import { outreachFixtures } from "./fixtures/outreach";
import { outreachRoutes } from "./handlers/outreach";
import { demoInboxReplies, demoQueue, demoSequenceRows } from "./outreach-data";
import { getDemoState, updateDemoState } from "./store";
import type { DemoState, NetworkData, SettingsData } from "./types";

const NOW = new Date();
const id = (n: number) =>
  `a0000000-0000-4000-8000-${n.toString().padStart(12, "0")}`;

const network: NetworkData = {
  folders: [],
  lists: [
    { id: id(900), name: "Product", type: "leads", folder_id: null, position: 0 },
  ],
  leads: Array.from({ length: 24 }, (_, n) => ({
    id: id(n + 1),
    full_name: `Person ${n + 1}`,
    email: `person${n + 1}@example.com`,
    linkedin_url: null,
    company: "Example Co",
    job_title: "Designer",
    location: null,
    phone: null,
    priority: null,
    created_at: NOW.toISOString(),
    bio: null,
    list_ids: [id(900)],
  })),
  companies: [],
  tags: [],
  logos: {},
  templates: [],
};

const settings: Pick<SettingsData, "mailboxes" | "settings"> = {
  mailboxes: [
    {
      id: id(800),
      address: "me@example.com",
      status: "active",
      daily_cap: 50,
      signature: null,
      history_id: null,
      next_send_not_before: null,
      token_issued_at: NOW.toISOString(),
      created_at: NOW.toISOString(),
    },
  ],
  settings: {
    id: 1,
    default_daily_cap: 50,
    timezone: "America/New_York",
    min_gap_seconds: 120,
    max_gap_seconds: 300,
    default_window_days: [1, 2, 3, 4, 5],
    default_window_start: "09:00:00",
    default_window_end: "17:00:00",
  },
};

async function call(method: string, path: string, body?: unknown) {
  const url = new URL(path, "http://demo.test");
  for (const route of outreachRoutes) {
    const match = route.pattern.exec(url.pathname);
    if (route.method !== method || match === null) continue;
    const response = await route.handle({
      url,
      params: { ...match.groups },
      body: body ?? null,
      signal: undefined,
      serverFetch: () => Promise.reject(new Error("no network")),
    });
    const text = await response.text();
    return { status: response.status, data: text ? JSON.parse(text) : null };
  }
  throw new Error(`no route for ${method} ${path}`);
}

beforeEach(() => {
  updateDemoState((draft) => {
    Object.assign(
      draft,
      structuredClone({ ...network, ...settings }),
      outreachFixtures(NOW, network, settings),
    );
  });
});

describe("outreach fixtures", () => {
  it("has one finished, one active and one draft sequence", () => {
    const rows = demoSequenceRows(getDemoState());
    expect(rows.map((row) => row.status).sort()).toEqual([
      "active",
      "completed",
      "draft",
    ]);
  });

  it("is internally consistent and only uses example.com", () => {
    const state: DemoState = getDemoState();
    const enrollments = new Set(state.enrollments.map((row) => row.id));
    const messages = new Set(state.messages.map((row) => row.id));
    for (const message of state.messages) {
      expect(enrollments.has(message.enrollment_id)).toBe(true);
      expect(message.to_email).toMatch(/@example\.com$/);
      if (message.status === "sent") {
        expect(Date.parse(message.sent_at!)).toBeLessThan(NOW.getTime());
      } else {
        expect(Date.parse(message.scheduled_at)).toBeGreaterThan(NOW.getTime());
      }
    }
    for (const event of state.events) {
      expect(messages.has(event.message_id)).toBe(true);
      expect(Date.parse(event.occurred_at)).toBeLessThan(NOW.getTime());
    }
    for (const thread of state.threads) {
      expect(threadIdSchema.safeParse(thread.threadId).success).toBe(true);
    }
    for (const sequence of state.sequences) {
      const steps = state.steps.filter((s) => s.sequence_id === sequence.id);
      expect(sequenceStepsSchema.safeParse({ steps }).success).toBe(true);
    }
    const replies = demoInboxReplies(state, null);
    expect(replies.length).toBeGreaterThan(2);
    expect(replies.filter((reply) => reply.unread)).toHaveLength(2);
    expect(demoQueue(state).rows.length).toBeGreaterThan(0);
  });

  it("is empty but valid without leads or mailboxes", () => {
    const data = outreachFixtures(
      NOW,
      { ...network, leads: [] },
      { ...settings, mailboxes: [] },
    );
    expect(data.sequences.map((row) => row.status)).toEqual(["draft"]);
    expect(data.messages).toEqual([]);
  });
});

describe("launch", () => {
  async function createDraft(leadIds: string[]) {
    const created = await call("POST", "/api/sequences", {
      name: "New",
      mailbox_id: id(800),
      audience_list_ids: [id(900)],
      audience_lead_ids: leadIds,
    });
    expect(created.status).toBe(201);
    const sequenceId: string = created.data.sequence.id;
    const saved = await call("PUT", `/api/sequences/${sequenceId}/steps`, {
      steps: [
        {
          position: 0,
          template_id: null,
          subject_override: "Hi {{first_name}}",
          body_override: "<p>Hello</p>",
          days_after_previous: 0,
        },
        {
          position: 1,
          template_id: null,
          subject_override: null,
          body_override: "<p>Again</p>",
          days_after_previous: 3,
        },
      ],
    });
    expect(saved).toEqual({ status: 200, data: { count: 2 } });
    return sequenceId;
  }

  it("sends openers, queues follow-ups and cannot run twice", async () => {
    const leads = [id(23), id(24)];
    const sequenceId = await createDraft(leads);

    const preview = await call(
      "POST",
      `/api/sequences/${sequenceId}/preview`,
      { lead_ids: leads },
    );
    expect(preview.data.preview.emails).toHaveLength(4);

    const launched = await call(
      "POST",
      `/api/sequences/${sequenceId}/launch`,
      { lead_ids: leads },
    );
    expect(launched.status).toBe(200);
    expect(launched.data.result).toMatchObject({
      enrolled: 2,
      messages_created: 4,
    });

    const queued = demoQueue(getDemoState()).rows.filter(
      (row) => row.sequenceId === sequenceId,
    );
    expect(queued.map((row) => row.state)).toEqual(["upcoming", "upcoming"]);

    const again = await call("POST", `/api/sequences/${sequenceId}/launch`, {
      lead_ids: leads,
    });
    expect(again).toEqual({
      status: 409,
      data: { error: "sequence_not_draft" },
    });

    expect(
      (await call("POST", `/api/sequences/${sequenceId}/pause`)).data.sequence
        .paused_at,
    ).not.toBeNull();
    expect((await call("DELETE", `/api/sequences/${sequenceId}`)).status).toBe(
      204,
    );
    expect(
      getDemoState().messages.some((m) => m.sequence_id === sequenceId),
    ).toBe(false);
  });

});

describe("inbox reply", () => {
  it("appends once per client token and marks the thread read", async () => {
    const [first] = demoInboxReplies(getDemoState(), null);
    const path = `/api/inbox/threads/${first.threadId}`;
    const before = (await call("GET", path)).data.messages.length;
    const body = { body: "<p>Sounds good</p>", client_token: id(600) };

    expect((await call("POST", `${path}/reply`, body)).status).toBe(200);
    const replay = await call("POST", `${path}/reply`, body);
    expect(replay.data.message.replayed).toBe(true);
    expect((await call("GET", path)).data.messages).toHaveLength(before + 1);

    const unread = (await call("GET", "/api/inbox/unread")).data.count;
    expect((await call("POST", `${path}/read`)).data.count).toBe(unread - 1);
  });

  it("offers reply, reply all, and one person on the assistant's thread", async () => {
    const [first] = demoInboxReplies(getDemoState(), null);
    const path = `/api/inbox/threads/${first.threadId}`;
    const { replyOptions } = (await call("GET", path)).data;
    const anna = "anna.reyes@example.com";
    expect(replyOptions.participants).toHaveLength(2);
    expect(replyOptions.reply.to).toEqual([{ name: "Anna Reyes", email: anna }]);
    expect(replyOptions.replyAll.cc).toHaveLength(1);

    const send = (n: number, recipients: unknown) =>
      call("POST", `${path}/reply`, {
        body: "<p>Tuesday works</p>",
        client_token: id(n),
        recipients,
      });
    expect(
      (await send(601, { mode: "only", email: "stranger@example.com" })).data,
    ).toMatchObject({ error: "invalid_reply_recipient" });
    expect(
      (await send(602, { mode: "reply", shown: { to: [], cc: [] } })).data,
    ).toMatchObject({ error: "reply_recipients_changed" });
    expect((await send(603, { mode: "reply_all" })).status).toBe(200);
    expect((await call("GET", path)).data.messages.at(-1)).toMatchObject({
      to: anna,
      cc: replyOptions.participants[1].email,
    });
  });

  it("rejects an empty reply", async () => {
    const [first] = demoInboxReplies(getDemoState(), null);
    const result = await call(
      "POST",
      `/api/inbox/threads/${first.threadId}/reply`,
      { body: "<p></p>", client_token: id(601) },
    );
    expect(result.status).toBe(400);
    expect(result.data.error).toBe("invalid_reply_body");
  });
});
