import { describe, expect, it } from "vitest";

import { decidePollAction } from "./decide";
import type { EnrollmentCandidate, PollAction } from "./types";

const NOOP: PollAction = {
  event: null,
  enrollment: null,
  suppress: null,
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
        suppress: null,
        cancelRemaining: true,
      });
    });

    it("no-ops when already replied", () => {
      expect(
        decidePollAction({
          kind: "reply",
          matched: candidate(),
          currentStatus: "replied",
        }),
      ).toEqual(NOOP);
    });

    it.each(["bounced", "stopped"] as const)(
      "no-ops when the enrollment is %s",
      (status) => {
        expect(
          decidePollAction({ kind: "reply", matched: candidate(), currentStatus: status }),
        ).toEqual(NOOP);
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
        suppress: null,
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
    it("marks an active enrollment bounced, suppresses, and cancels", () => {
      expect(
        decidePollAction({
          kind: "bounce",
          matched: candidate(),
          currentStatus: "active",
        }),
      ).toEqual({
        event: "bounce",
        enrollment: "bounced",
        suppress: { email: "lead@example.com", reason: "bounce" },
        cancelRemaining: true,
      });
    });

    it.each(["replied", "bounced", "stopped"] as const)(
      "no-ops when the enrollment is %s",
      (status) => {
        expect(
          decidePollAction({ kind: "bounce", matched: candidate(), currentStatus: status }),
        ).toEqual(NOOP);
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
        suppress: null,
        cancelRemaining: false,
      });
    });

    it("no-ops with no matched enrollment", () => {
      expect(
        decidePollAction({ kind: "bounce", matched: null, currentStatus: null }),
      ).toEqual(NOOP);
    });
  });

  describe("unsubscribes", () => {
    it("stops an active enrollment, suppresses, and cancels", () => {
      expect(
        decidePollAction({
          kind: "unsubscribe",
          matched: candidate(),
          currentStatus: "active",
        }),
      ).toEqual({
        event: "unsubscribe",
        enrollment: "stopped",
        suppress: { email: "lead@example.com", reason: "unsubscribe" },
        cancelRemaining: true,
      });
    });

    it.each(["replied", "bounced"] as const)(
      "stops a %s enrollment: an explicit opt-out wins",
      (status) => {
        expect(
          decidePollAction({ kind: "unsubscribe", matched: candidate(), currentStatus: status }),
        ).toEqual({
          event: "unsubscribe",
          enrollment: "stopped",
          suppress: { email: "lead@example.com", reason: "unsubscribe" },
          cancelRemaining: true,
        });
      },
    );

    it("re-asserts suppression only when already stopped (idempotent)", () => {
      expect(
        decidePollAction({
          kind: "unsubscribe",
          matched: candidate(),
          currentStatus: "stopped",
        }),
      ).toEqual({
        ...NOOP,
        suppress: { email: "lead@example.com", reason: "unsubscribe" },
      });
    });

    it("never changes a completed enrollment but still suppresses", () => {
      expect(
        decidePollAction({
          kind: "unsubscribe",
          matched: candidate(),
          currentStatus: "completed",
        }),
      ).toEqual({
        ...NOOP,
        suppress: { email: "lead@example.com", reason: "unsubscribe" },
      });
    });

    it("suppresses the sender when no enrollment matched", () => {
      expect(
        decidePollAction({
          kind: "unsubscribe",
          matched: null,
          currentStatus: null,
          senderEmail: "stranger@example.com",
        }),
      ).toEqual({
        ...NOOP,
        suppress: { email: "stranger@example.com", reason: "unsubscribe" },
      });
    });

    it("no-ops when no enrollment matched and the sender is unknown", () => {
      expect(
        decidePollAction({
          kind: "unsubscribe",
          matched: null,
          currentStatus: null,
          senderEmail: null,
        }),
      ).toEqual(NOOP);
    });
  });
});
