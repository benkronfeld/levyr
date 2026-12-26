import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/cron-runs", () => ({
  insertCronRun: vi.fn(),
  finishCronRun: vi.fn(),
  purgeOldRuns: vi.fn(),
}));
vi.mock("./checks", () => ({ runHealthChecks: vi.fn() }));
vi.mock("./record", () => ({ recordAppError: vi.fn() }));

import {
  finishCronRun,
  insertCronRun,
  purgeOldRuns,
} from "@/lib/supabase/cron-runs";

import { runHealthChecks } from "./checks";
import { pollReport, runWithHeartbeat, tickCounters } from "./heartbeat";
import { recordAppError } from "./record";

const work = async () => ({
  value: "done",
  outcome: "ok" as const,
  counters: { claimed: 1 },
  errorCode: null,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-26T10:30:00Z"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(insertCronRun).mockResolvedValue("run-1");
});

afterEach(() => {
  vi.useRealTimers();
});

describe("runWithHeartbeat", () => {
  it("starts and finishes a run, then checks health", async () => {
    await expect(runWithHeartbeat("tick", work)).resolves.toBe("done");
    expect(finishCronRun).toHaveBeenCalledWith("run-1", {
      outcome: "ok",
      counters: { claimed: 1 },
      errorCode: null,
    });
    expect(runHealthChecks).toHaveBeenCalledWith("tick");
  });

  it("records a thrown job as an error and rethrows", async () => {
    const failure = new Error("secret@example.com");
    await expect(
      runWithHeartbeat("tick", () => Promise.reject(failure)),
    ).rejects.toBe(failure);
    expect(finishCronRun).toHaveBeenCalledWith("run-1", {
      outcome: "error",
      counters: {},
      errorCode: "tick_failed",
    });
    expect(recordAppError).toHaveBeenCalledWith(
      expect.objectContaining({ code: "tick_failed" }),
    );
    expect(runHealthChecks).toHaveBeenCalled();
  });

  it("runs the job when every heartbeat call fails", async () => {
    vi.mocked(insertCronRun).mockRejectedValue(new Error("no table"));
    vi.mocked(runHealthChecks).mockRejectedValue(new Error("boom"));
    await expect(runWithHeartbeat("tick", work)).resolves.toBe("done");
    expect(finishCronRun).not.toHaveBeenCalled();
  });

  it("does not wait for a hung start before running the job", async () => {
    vi.mocked(insertCronRun).mockReturnValue(new Promise(() => {}));
    const job = vi.fn(work);
    const result = runWithHeartbeat("tick", job);
    expect(job).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(3_000);
    await expect(result).resolves.toBe("done");
  });

  it("gives up on hung health checks", async () => {
    vi.mocked(runHealthChecks).mockReturnValue(new Promise(() => {}));
    const result = runWithHeartbeat("tick", work);
    await vi.advanceTimersByTimeAsync(32_000);
    await expect(result).resolves.toBe("done");
  });

  it("purges only from the first poll of an hour", async () => {
    await runWithHeartbeat("poll", work);
    await runWithHeartbeat("tick", work);
    expect(purgeOldRuns).not.toHaveBeenCalled();
    vi.setSystemTime(new Date("2026-12-26T11:02:00Z"));
    await runWithHeartbeat("poll", work);
    expect(purgeOldRuns).toHaveBeenCalledTimes(1);
  });
});

describe("pollReport", () => {
  it("is an error only when every mailbox failed", () => {
    expect(pollReport([{ ok: false }, { ok: false }])).toMatchObject({
      outcome: "error",
      errorCode: "all_mailboxes_failed",
    });
    expect(pollReport([{ ok: false }, { ok: true, replied: 2 }])).toMatchObject({
      outcome: "ok",
      counters: { mailboxes: 2, failed: 1, replied: 2 },
    });
    expect(pollReport([]).outcome).toBe("ok");
  });
});

describe("tickCounters", () => {
  it("counts the send outcome", () => {
    const base = {
      reconciled: { reconciled: 1, failed: 0, pending: 0 },
      resumed: { resumed: 0, pending: 0 },
    };
    expect(tickCounters({ ...base, outcome: null })).toMatchObject({
      claimed: 0,
      reconciled: 1,
    });
    expect(
      tickCounters({ ...base, outcome: { status: "ambiguous" } }),
    ).toMatchObject({ claimed: 1, ambiguous: 1 });
  });
});
