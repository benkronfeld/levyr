import { beforeEach, describe, expect, it } from "vitest";

import { buildDemoDashboard } from "./dashboard";
import { settingsFixtures } from "./fixtures/settings";
import { settingsRoutes } from "./handlers/settings";
import { getDemoState, resetDemoState } from "./store";
import type { DemoState } from "./types";
import { demoUsageReport, parseDemoCredit } from "./usage";

const NOW = new Date("2026-06-17T16:00:00Z");

async function call(method: string, path: string, body?: unknown) {
  const url = new URL(path, "http://demo.test");
  for (const route of settingsRoutes) {
    const match = route.method === method && route.pattern.exec(url.pathname);
    if (!match) continue;
    return route.handle({
      url,
      params: { ...match.groups },
      body: body ?? null,
      signal: undefined,
      serverFetch: fetch,
    });
  }
  throw new Error(`No demo route for ${method} ${path}`);
}

beforeEach(() => resetDemoState());

describe("settings fixtures", () => {
  it("uses only example.com addresses", () => {
    const { mailboxes } = settingsFixtures(NOW);
    for (const { address } of mailboxes) {
      expect(address).toMatch(/@example\.com$/);
    }
  });
});

describe("demo settings routes", () => {
  it("edits a mailbox cap and clears an empty signature", async () => {
    const { id } = getDemoState().mailboxes[0];
    const response = await call("PATCH", `/api/mailboxes/${id}`, {
      daily_cap: 10,
      signature: "<p></p>",
    });
    expect(response.status).toBe(200);
    expect(getDemoState().mailboxes[0]).toMatchObject({
      daily_cap: 10,
      signature: null,
    });
  });

  it("does not disconnect a mailbox", async () => {
    const { id } = getDemoState().mailboxes[0];
    expect((await call("DELETE", `/api/mailboxes/${id}`)).status).toBe(403);
  });

  it("rejects a max gap below the stored min gap", async () => {
    const response = await call("PATCH", "/api/settings", {
      max_gap_seconds: 30,
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      field_errors: { max_gap_seconds: expect.any(String) },
    });
    expect(getDemoState().settings.max_gap_seconds).toBe(300);
  });

});

describe("demo dashboard", () => {
  const [mailbox, other] = settingsFixtures(NOW).mailboxes;
  const message = (id: string, status: "sent" | "scheduled") => ({
    id,
    enrollment_id: `e-${id}`,
    sequence_id: "s",
    mailbox_id: mailbox.id,
    status,
    sent_at: status === "sent" ? NOW.toISOString() : null,
  });
  const state = () =>
    ({
      ...settingsFixtures(NOW),
      leads: [{ created_at: NOW.toISOString() }],
      sequences: [{ id: "s", status: "active", mailbox_id: mailbox.id }],
      messages: [
        message("1", "sent"),
        message("2", "sent"),
        message("3", "scheduled"),
      ],
      events: [
        { type: "open", message_id: "1", enrollment_id: "e-1" },
        { type: "reply", message_id: "2", enrollment_id: "e-2" },
      ],
    }) as unknown as DemoState;

  it("counts the period and the current values", () => {
    const data = buildDemoDashboard(state(), {
      view: "week",
      mailboxId: null,
      now: NOW,
    });
    expect(data.period).toMatchObject({
      contactsAdded: 1,
      sent: 2,
      opened: 1,
      replied: 1,
      replyRate: 0.5,
    });
    expect(data.current).toEqual({
      activeSequences: 1,
      sentToday: 2,
      queued: 1,
    });
  });

  it("filters by mailbox and ignores an unknown one", () => {
    const view = (mailboxId: string) =>
      buildDemoDashboard(state(), { view: "week", mailboxId, now: NOW });
    expect(view(other.id).period).toMatchObject({ contactsAdded: 1, sent: 0 });
    expect(view(other.id).current.queued).toBe(0);
    expect(view("nope").mailboxId).toBeNull();
  });
});

describe("demo usage", () => {
  it("builds a sample report for the current month", () => {
    const report = demoUsageReport(NOW, "America/New_York");
    expect(report.hasUsage).toBe(true);
    expect(report.totalUsd).toBeCloseTo(1.21);
  });

  it("accepts only a credit balance", () => {
    const credit = { limit_usd: 1, spent_usd: 0.25, remaining_usd: 0.75 };
    expect(parseDemoCredit(credit)).toEqual(credit);
    expect(parseDemoCredit({ error: "demo_unavailable" })).toBeNull();
  });
});
