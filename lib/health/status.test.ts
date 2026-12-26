import { describe, expect, it } from "vitest";

import { jobStatus } from "./status";
import type { CronRun, JobName } from "./types";

const NOW = new Date("2026-12-23T12:00:00Z");

function run(minutesAgo: number, outcome: "ok" | "error" = "ok"): CronRun {
  const at = new Date(NOW.getTime() - minutesAgo * 60_000).toISOString();
  return {
    id: "r",
    job: "tick",
    startedAt: at,
    finishedAt: at,
    outcome,
    counters: {},
    errorCode: null,
  };
}

describe("jobStatus", () => {
  it.each<[JobName, number, string]>([
    ["tick", 1, "ok"],
    ["tick", 5, "warning"],
    ["tick", 10, "alert"],
    ["poll", 14, "ok"],
    ["poll", 15, "warning"],
    ["poll", 30, "alert"],
  ])("%s last succeeded %i minutes ago: %s", (job, minutes, state) => {
    expect(jobStatus(job, run(minutes), null, NOW).state).toBe(state);
  });

  it("is never before the first run", () => {
    expect(jobStatus("tick", null, null, NOW).state).toBe("never");
  });

  it("alerts when every run has failed", () => {
    expect(jobStatus("tick", null, run(1, "error"), NOW).state).toBe("alert");
  });
});
