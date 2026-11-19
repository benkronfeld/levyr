import { describe, expect, it } from "vitest";

import { currentStateLabel, daysUntilSend, deriveCurrentState } from "./state";
import type { CurrentStateInput } from "./state";

const NOW = new Date("2026-11-15T12:00:00.000Z");
const DAY_MS = 86_400_000;

function input(overrides: Partial<CurrentStateInput> = {}): CurrentStateInput {
  return {
    status: "active",
    paused_at: null,
    scheduled_ats: [],
    sent_count: 0,
    active_enrollment_count: 0,
    now: NOW,
    ...overrides,
  };
}

describe("daysUntilSend", () => {
  it("rounds up partial days and never goes negative", () => {
    expect(
      daysUntilSend(new Date(NOW.getTime() + 1.5 * DAY_MS).toISOString(), NOW),
    ).toBe(2);
    expect(
      daysUntilSend(new Date(NOW.getTime() - DAY_MS).toISOString(), NOW),
    ).toBe(0);
  });

  it("returns 0 for an invalid timestamp", () => {
    expect(daysUntilSend("nope", NOW)).toBe(0);
  });
});

describe("deriveCurrentState", () => {
  it("reports finished for a completed sequence", () => {
    expect(deriveCurrentState(input({ status: "completed" }))).toEqual({
      kind: "finished",
    });
  });

  it("reports not_started when nothing is sent or scheduled", () => {
    expect(
      deriveCurrentState(input({ status: "draft", active_enrollment_count: 2 })),
    ).toEqual({ kind: "not_started" });
  });

  it("reports not_started before paused when nothing is queued", () => {
    expect(
      deriveCurrentState(
        input({ paused_at: NOW.toISOString(), sent_count: 0 }),
      ),
    ).toEqual({ kind: "not_started" });
  });

  it("reports paused ahead of scheduled work", () => {
    expect(
      deriveCurrentState(
        input({
          paused_at: NOW.toISOString(),
          scheduled_ats: [new Date(NOW.getTime() + DAY_MS).toISOString()],
          sent_count: 1,
        }),
      ),
    ).toEqual({ kind: "paused" });
  });

  it("reports the earliest future send with whole days", () => {
    const soon = new Date(NOW.getTime() + 2.2 * DAY_MS).toISOString();
    const later = new Date(NOW.getTime() + 9 * DAY_MS).toISOString();

    expect(
      deriveCurrentState(
        input({ scheduled_ats: [later, soon], sent_count: 1 }),
      ),
    ).toEqual({ kind: "next_follow_up", next_send_at: soon, days: 3 });
  });

  it("rounds a future send in less than a day up to one day", () => {
    const soon = new Date(NOW.getTime() + 60_000).toISOString();

    expect(
      deriveCurrentState(input({ scheduled_ats: [soon], sent_count: 1 })),
    ).toEqual({ kind: "next_follow_up", next_send_at: soon, days: 1 });
  });

  it("reports stalled when active enrollments have nothing scheduled", () => {
    expect(
      deriveCurrentState(
        input({
          scheduled_ats: [new Date(NOW.getTime() - DAY_MS).toISOString()],
          sent_count: 1,
          active_enrollment_count: 1,
        }),
      ),
    ).toEqual({ kind: "stalled" });
  });

  it("reports finished when sends exist and no enrollment is active", () => {
    expect(
      deriveCurrentState(input({ sent_count: 3, active_enrollment_count: 0 })),
    ).toEqual({ kind: "finished" });
  });
});

describe("currentStateLabel", () => {
  it("returns the exact table copy", () => {
    expect(currentStateLabel({ kind: "not_started" })).toBe("Not started");
    expect(currentStateLabel({ kind: "next_follow_up", days: 0 })).toBe(
      "Next follow-up today",
    );
    expect(currentStateLabel({ kind: "next_follow_up", days: 1 })).toBe(
      "Next follow-up in 1 day",
    );
    expect(currentStateLabel({ kind: "next_follow_up", days: 4 })).toBe(
      "Next follow-up in 4 days",
    );
    expect(currentStateLabel({ kind: "paused" })).toBe("Paused");
    expect(currentStateLabel({ kind: "stalled" })).toBe("Stalled");
    expect(currentStateLabel({ kind: "finished" })).toBe("Finished");
  });
});
