import { describe, expect, it } from "vitest";

import { progressionSegments } from "./progression";
import type { SequenceProgression } from "./types";

function build(
  steps: { sent: number; total: number }[],
  complete: boolean,
): SequenceProgression {
  const sentMessages = steps.reduce((sum, step) => sum + step.sent, 0);
  const totalMessages = steps.reduce((sum, step) => sum + step.total, 0);
  return {
    steps: steps.map((step, position) => ({ position, ...step })),
    sent_messages: sentMessages,
    total_messages: totalMessages,
    complete,
  };
}

describe("progressionSegments", () => {
  it("returns no segments for a sequence with no steps", () => {
    expect(progressionSegments(build([], false))).toEqual([]);
  });

  it("fills each segment by its own sent share while a run is in progress", () => {
    const progression = build(
      [
        { sent: 4, total: 4 },
        { sent: 1, total: 4 },
        { sent: 0, total: 0 },
      ],
      false,
    );

    expect(progressionSegments(progression)).toEqual([100, 25, 0]);
  });

  it("fills every segment once the sequence is complete", () => {
    // A two-step run where every contact replied after step 0: the follow-up
    // message was cancelled, so its segment has no messages at all.
    const progression = build(
      [
        { sent: 5, total: 5 },
        { sent: 0, total: 0 },
      ],
      true,
    );

    expect(progressionSegments(progression)).toEqual([100, 100]);
  });

  it("fills untouched later steps when the run ends early after a reply", () => {
    const progression = build(
      [
        { sent: 3, total: 3 },
        { sent: 3, total: 3 },
        { sent: 0, total: 0 },
        { sent: 0, total: 0 },
      ],
      true,
    );

    expect(progressionSegments(progression)).toEqual([100, 100, 100, 100]);
  });

  it("never reports more than a full segment", () => {
    const progression = build([{ sent: 3, total: 2 }], false);

    expect(progressionSegments(progression)).toEqual([100]);
  });

  it("keeps an unstarted draft empty", () => {
    const progression = build(
      [
        { sent: 0, total: 0 },
        { sent: 0, total: 0 },
      ],
      false,
    );

    expect(progressionSegments(progression)).toEqual([0, 0]);
  });
});
