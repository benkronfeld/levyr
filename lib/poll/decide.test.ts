import { describe, expect, it } from "vitest";

import { decidePollAction } from "./decide";
import type { EnrollmentCandidate, PollAction } from "./types";

const NOOP: PollAction = {
  event: null,
  enrollment: null,
  cancelRemaining: false,
};

function candidate(
  overrides: Partial<EnrollmentCandidate> = {},
): EnrollmentCandidate {
  return {
    messageId: "message-1",
    enrollmentId: "enrollment-1",
    sequenceId: "sequence-1",
    threadId: "thread-1",
    rfc822MessageId: "<abc@example.com>",
    renderedSubject: "Quick question",
    sentAt: "2026-11-01T12:00:00.000Z",
    enrollmentStatus: "active",
    leadEmail: "lead@example.com",
    leadName: "Lead Person",
    ...overrides,
  };
}

describe("decidePollAction", () => {
  it.each(["own", "ignore"] as const)("no-ops for %s", (kind) => {
    expect(
      decidePollAction({ kind, matched: candidate(), currentStatus: "active" }),
    ).toEqual(NOOP);
  });

  describe("replies", () => {
    it("marks an active enrollment replied and cancels the rest", () => {
      expect(
        decidePollAction({
          kind: "reply",
          matched: candidate(),
          currentStatus: "active",
        }),
      ).toEqual({
        event: "reply",
        enrollment: "replied",
        cancelRemaining: true,
      });
    });

    it.each(["replied", "bounced", "stopped"] as const)(
      "records a later reply on a %s enrollment without changing it",
      (status) => {
        expect(
          decidePollAction({ kind: "reply", matched: candidate(), currentStatus: status }),
        ).toEqual({ event: "reply", enrollment: null, cancelRemaining: false });
      },
    );

    it("records a reply event for a completed enrollment without changing it", () => {
      expect(
        decidePollAction({
          kind: "reply",
          matched: candidate(),
          currentStatus: "completed",
        }),
      ).toEqual({
        event: "reply",
        enrollment: null,
        cancelRemaining: false,
      });
    });

    it("no-ops with no matched enrollment", () => {
      expect(
        decidePollAction({ kind: "reply", matched: null, currentStatus: null }),
      ).toEqual(NOOP);
    });
  });

  describe("bounces", () => {
    it("marks an active enrollment bounced and cancels", () => {
      expect(
        decidePollAction({
          kind: "bounce",
          matched: candidate(),
          currentStatus: "active",
        }),
      ).toEqual({
        event: "bounce",
        enrollment: "bounced",
        cancelRemaining: true,
      });
    });

    it.each(["replied", "bounced", "stopped"] as const)(
      "records a bounce on a %s enrollment so the address stays blocked",
      (status) => {
        expect(
          decidePollAction({ kind: "bounce", matched: candidate(), currentStatus: status }),
        ).toEqual({ event: "bounce", enrollment: null, cancelRemaining: false });
      },
    );

    it("records a bounce event for a completed enrollment without changing it", () => {
      expect(
        decidePollAction({
          kind: "bounce",
          matched: candidate(),
          currentStatus: "completed",
        }),
      ).toEqual({
        event: "bounce",
        enrollment: null,
        cancelRemaining: false,
      });
    });

    it("no-ops with no matched enrollment", () => {
      expect(
        decidePollAction({ kind: "bounce", matched: null, currentStatus: null }),
      ).toEqual(NOOP);
    });
  });

});
