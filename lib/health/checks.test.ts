import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/app-errors", () => ({
  listUnresolvedErrors: vi.fn(),
  resolveAppErrorsByKey: vi.fn(),
}));
vi.mock("@/lib/supabase/cron-runs", () => ({ getLatestRun: vi.fn() }));
vi.mock("@/lib/supabase/health-checks", () => ({ getLastRunAt: vi.fn() }));
vi.mock("@/lib/supabase/health", () => ({
  countSendFailuresSince: vi.fn(),
  loadHealthData: vi.fn(),
  loadResolvedErrorKeys: vi.fn(),
}));
vi.mock("@/lib/supabase/mailboxes", () => ({ listMailboxes: vi.fn() }));
vi.mock("./alerts", () => ({ sendPendingAlerts: vi.fn() }));
vi.mock("./invariants", () => ({ findInvariants: vi.fn() }));
vi.mock("./record", () => ({ recordAppError: vi.fn() }));

import {
  listUnresolvedErrors,
  resolveAppErrorsByKey,
} from "@/lib/supabase/app-errors";
import { getLatestRun } from "@/lib/supabase/cron-runs";
import {
  countSendFailuresSince,
  loadResolvedErrorKeys,
} from "@/lib/supabase/health";
import { getLastRunAt } from "@/lib/supabase/health-checks";
import { listMailboxes } from "@/lib/supabase/mailboxes";

import { sendPendingAlerts } from "./alerts";
import { runHealthChecks } from "./checks";
import { recordMailboxPaused } from "./failures";
import { findInvariants } from "./invariants";
import { recordAppError } from "./record";

const recorded = () =>
  vi.mocked(recordAppError).mock.calls.map(([input]) => input.dedupeKey);
const resolved = () =>
  vi.mocked(resolveAppErrorsByKey).mock.calls.flatMap(([keys]) => [...keys]);

function open(...keys: string[]) {
  vi.mocked(listUnresolvedErrors).mockResolvedValue(
    keys.map((dedupeKey) => ({
      dedupeKey,
      scope: dedupeKey.split(":")[0],
      code: dedupeKey.split(":")[1],
      lastSeenAt: new Date().toISOString(),
    })) as never,
  );
}

const finding = (code: string, recordId: string) =>
  ({ code, recordId, title: "t", href: "/sequences/s1/engagement" }) as never;

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  open();
  vi.mocked(getLatestRun).mockResolvedValue(null);
  vi.mocked(getLastRunAt).mockResolvedValue(null);
  vi.mocked(listMailboxes).mockResolvedValue([]);
  vi.mocked(countSendFailuresSince).mockResolvedValue(0);
  vi.mocked(findInvariants).mockReturnValue([]);
  vi.mocked(loadResolvedErrorKeys).mockResolvedValue(new Set());
});

describe("runHealthChecks", () => {
  it("records a stale job, a paused mailbox and repeated failures", async () => {
    const old = new Date(Date.now() - 3_600_000).toISOString();
    vi.mocked(getLatestRun).mockResolvedValue({
      startedAt: old,
      finishedAt: old,
    } as never);
    vi.mocked(listMailboxes).mockResolvedValue([
      { id: "a", status: "paused" },
    ] as never);
    vi.mocked(countSendFailuresSince).mockResolvedValue(3);
    await runHealthChecks("poll");

    expect(recorded().sort()).toEqual([
      "job:tick_stale",
      "mailbox:paused:a",
      "send:repeated_failures",
    ]);
    expect(findInvariants).not.toHaveBeenCalled();
    expect(sendPendingAlerts).toHaveBeenCalled();
  });

  it("shares one row per paused mailbox with the send path", async () => {
    await recordMailboxPaused("a");
    const [first] = vi.mocked(recordAppError).mock.calls[0];
    expect(first).toMatchObject({ dedupeKey: "mailbox:paused:a", context: { mailboxId: "a" } });

    open(first.dedupeKey!);
    vi.mocked(listMailboxes).mockResolvedValue([{ id: "a", status: "active" }] as never);
    await runHealthChecks("tick");

    expect(resolved()).toContain(first.dedupeKey);
  });

  it("records findings and resolves the ones that cleared", async () => {
    open("invariant:overdue:gone", "invariant:duplicate_send:old");
    vi.mocked(findInvariants).mockReturnValue([finding("overdue", "m1")]);
    await runHealthChecks("tick");

    expect(recorded()).toEqual(["invariant:overdue:m1"]);
    expect(resolved()).toEqual(["invariant:overdue:gone"]);
  });

  it("does not repeat an open finding or reopen a dismissed duplicate", async () => {
    open("invariant:overdue:m1");
    vi.mocked(loadResolvedErrorKeys).mockResolvedValue(
      new Set(["invariant:duplicate_send:m2"]),
    );
    vi.mocked(findInvariants).mockReturnValue([
      finding("overdue", "m1"),
      finding("duplicate_send", "m2"),
    ]);
    await runHealthChecks("tick");
    expect(recordAppError).not.toHaveBeenCalled();
  });

  it.each(["tick", "poll"] as const)(
    "raises a stale two-day heartbeat from the %s",
    async (job) => {
      vi.mocked(getLastRunAt).mockResolvedValue(
        new Date(Date.now() - 51 * 3_600_000).toISOString(),
      );
      await runHealthChecks(job);
      expect(recorded()).toContain("healthcheck:stale");
    },
  );

  it("clears the two-day heartbeat once a run is recent", async () => {
    open("healthcheck:stale");
    vi.mocked(getLastRunAt).mockResolvedValue(new Date().toISOString());
    await runHealthChecks("poll");
    expect(resolved()).toContain("healthcheck:stale");
  });

  it("says nothing before the first two-day run", async () => {
    await runHealthChecks("poll");
    expect(recordAppError).not.toHaveBeenCalled();
  });

  it("keeps the other checks when the results table is missing", async () => {
    vi.mocked(getLastRunAt).mockRejectedValue(new Error("no table"));
    vi.mocked(countSendFailuresSince).mockResolvedValue(3);
    await runHealthChecks("poll");
    expect(recorded()).toEqual(["send:repeated_failures"]);
  });

  it("never throws, and still alerts when a check fails", async () => {
    vi.mocked(listUnresolvedErrors).mockRejectedValue(new Error("db down"));
    vi.mocked(sendPendingAlerts).mockRejectedValue(new Error("down"));
    await expect(runHealthChecks("tick")).resolves.toBeUndefined();
    expect(sendPendingAlerts).toHaveBeenCalled();
  });
});
