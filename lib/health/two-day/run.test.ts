import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Check } from "./types";

const registry = vi.hoisted(() => ({ checks: [] as Check[] }));

vi.mock("server-only", () => ({}));
vi.mock("./checks", () => ({
  get twoDayChecks() {
    return registry.checks;
  },
}));
vi.mock("@/lib/env", () => ({
  env: { demoUrl: () => "https://demo.example" },
}));
vi.mock("@/lib/health/alerts", () => ({
  appOrigin: () => "https://app.example",
  sendPendingAlerts: vi.fn(),
}));
vi.mock("@/lib/health/record", () => ({ recordAppError: vi.fn() }));
vi.mock("@/lib/supabase/app-errors", () => ({
  resolveAppErrorsByKey: vi.fn(),
}));
vi.mock("@/lib/supabase/health-checks", () => ({
  getLastRunAt: vi.fn(),
  getLatestHealthRun: vi.fn(),
  insertHealthRun: vi.fn(),
  purgeOldHealthResults: vi.fn(),
}));

import { sendPendingAlerts } from "@/lib/health/alerts";
import { recordAppError } from "@/lib/health/record";
import { resolveAppErrorsByKey } from "@/lib/supabase/app-errors";
import {
  getLastRunAt,
  getLatestHealthRun,
  insertHealthRun,
  purgeOldHealthResults,
} from "@/lib/supabase/health-checks";

import { loadTwoDayReport, runTwoDayChecks } from "./run";

const NOW = new Date("2026-12-30T08:17:00Z");

const check = (
  key: string,
  run: Check["run"],
  target: Check["target"] = "app",
): Check => ({ key, target, label: `Label ${key}`, run });

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getLastRunAt).mockResolvedValue(null);
  registry.checks = [
    check("ok", async () => ({ status: "pass", detail: "fine" })),
    check("low", async () => ({ status: "warn", detail: "x".repeat(400) })),
    check(
      "boom",
      async () => {
        throw new Error("secret@example.com");
      },
      "demo",
    ),
  ];
});

afterEach(() => {
  vi.useRealTimers();
});

describe("runTwoDayChecks", () => {
  it("stores one run with safe, capped details", async () => {
    await runTwoDayChecks("manual", NOW);
    const [runId, trigger, results] = vi.mocked(insertHealthRun).mock.calls[0];
    expect(runId).toMatch(/^[0-9a-f-]{36}$/);
    expect(trigger).toBe("manual");
    expect(results.map((result) => result.status)).toEqual([
      "pass",
      "warn",
      "fail",
    ]);
    expect(results[1].detail).toHaveLength(300);
    expect(results[2].detail).toBe("The check could not be completed.");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      "secret",
    );
  });

  it("passes both origins and the last run to each check", async () => {
    const run = vi.fn(async () => ({ status: "pass" as const, detail: "" }));
    registry.checks = [check("context", run)];
    vi.mocked(getLastRunAt).mockResolvedValue("2026-12-28T08:17:00Z");
    await runTwoDayChecks("scheduled", NOW);
    expect(run).toHaveBeenCalledWith({
      now: NOW,
      appOrigin: "https://app.example",
      demoOrigin: "https://demo.example",
      lastRunAt: "2026-12-28T08:17:00Z",
    });
  });

  it("opens an error per problem, closes what passes, then alerts", async () => {
    await runTwoDayChecks("scheduled", NOW);
    expect(
      vi.mocked(recordAppError).mock.calls.map(([input]) => input),
    ).toEqual([
      {
        scope: "healthcheck",
        code: "app_low",
        message: "App check needs attention: Label low.",
        dedupeKey: "healthcheck:app:low",
      },
      {
        scope: "healthcheck",
        code: "demo_boom",
        message: "Demo check failed: Label boom.",
        dedupeKey: "healthcheck:demo:boom:fail",
      },
    ]);
    expect(resolveAppErrorsByKey).toHaveBeenCalledWith([
      "healthcheck:stale",
      "healthcheck:app:ok",
      "healthcheck:app:ok:fail",
      "healthcheck:app:low:fail",
      "healthcheck:demo:boom",
    ]);
    expect(purgeOldHealthResults).toHaveBeenCalledWith(NOW);
    expect(sendPendingAlerts).toHaveBeenCalledTimes(1);
  });

  it("fails a check that hangs, without holding up the others", async () => {
    vi.useFakeTimers();
    registry.checks = [
      check("hang", () => new Promise(() => {})),
      check("ok", async () => ({ status: "pass", detail: "" })),
    ];
    const run = runTwoDayChecks("manual", NOW);
    await vi.advanceTimersByTimeAsync(10_000);
    const results = await run;
    expect(results[0]).toMatchObject({
      status: "fail",
      detail: "The check timed out.",
    });
    expect(results[1].status).toBe("pass");
  });

  it("keeps the run when the purge or the alert fails", async () => {
    vi.mocked(purgeOldHealthResults).mockRejectedValue(new Error("down"));
    vi.mocked(sendPendingAlerts).mockRejectedValue(new Error("down"));
    await expect(runTwoDayChecks("manual", NOW)).resolves.toHaveLength(3);
  });

  it("alerts nothing when the run cannot be stored", async () => {
    vi.mocked(insertHealthRun).mockRejectedValue(new Error("no table"));
    await expect(runTwoDayChecks("manual", NOW)).rejects.toThrow();
    expect(recordAppError).not.toHaveBeenCalled();
    expect(sendPendingAlerts).not.toHaveBeenCalled();
  });
});

describe("loadTwoDayReport", () => {
  it("is empty before the first run", async () => {
    vi.mocked(getLatestHealthRun).mockResolvedValue(null);
    await expect(loadTwoDayReport()).resolves.toEqual({
      lastRunAt: null,
      nextDueAt: null,
      results: [],
    });
  });

  it("labels and orders results; next due follows the scheduled run", async () => {
    vi.mocked(getLatestHealthRun).mockResolvedValue({
      checkedAt: "2026-12-30T12:00:00Z",
      results: [
        { target: "app", key: "old_check", status: "pass", detail: "" },
        { target: "app", key: "low", status: "warn", detail: "d" },
        { target: "app", key: "ok", status: "pass", detail: "" },
      ],
    });
    vi.mocked(getLastRunAt).mockResolvedValue("2026-12-29T08:00:00Z");
    const report = await loadTwoDayReport();
    expect(getLastRunAt).toHaveBeenCalledWith("scheduled");
    expect(report.lastRunAt).toBe("2026-12-30T12:00:00Z");
    expect(report.nextDueAt).toBe("2026-12-31T07:00:00.000Z");
    expect(report.results.map((result) => result.label)).toEqual([
      "Label ok",
      "Label low",
      "old check",
    ]);
  });
});
