import { describe, expect, it } from "vitest";

import { matchSpike, normalizeSubject } from "./match";
import type { MatchInput } from "./match";
import type { ClassifiedKind, SpikeCandidate } from "./types";

function spike(overrides: Partial<SpikeCandidate> = {}): SpikeCandidate {
  return {
    id: "spike-1",
    to_email: "alice@example.com",
    subject: "Quick question",
    rfc822_message_id: "<spike-1@mail.gatherer>",
    thread_id: "thread-1",
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function input(overrides: Partial<MatchInput> = {}): MatchInput {
  return {
    threadId: null,
    kind: "reply" as ClassifiedKind,
    headers: {},
    snippet: "",
    ...overrides,
  };
}

describe("normalizeSubject", () => {
  it("strips repeated leading reply and forward prefixes", () => {
    expect(normalizeSubject("Re: Fwd: FW: Hello there")).toBe("Hello there");
  });

  it("is case-insensitive and collapses whitespace", () => {
    expect(normalizeSubject("  RE:   Re:Hello   world  ")).toBe("Hello world");
  });

  it("leaves a plain subject alone", () => {
    expect(normalizeSubject("Hello world")).toBe("Hello world");
  });
});

describe("matchSpike", () => {
  it("matches on thread id", () => {
    const hit = matchSpike(input({ threadId: "thread-1" }), [spike()]);
    expect(hit?.id).toBe("spike-1");
  });

  it("matches on x-failed-recipients", () => {
    const hit = matchSpike(
      input({
        kind: "bounce",
        headers: { "x-failed-recipients": "Alice@Example.com" },
      }),
      [spike()],
    );
    expect(hit?.id).toBe("spike-1");
  });

  it("matches on the snippet containing the recipient", () => {
    const hit = matchSpike(
      input({ kind: "bounce", snippet: "Your message to alice@example.com could not be delivered" }),
      [spike()],
    );
    expect(hit?.id).toBe("spike-1");
  });

  it("matches on references with angle brackets", () => {
    const hit = matchSpike(
      input({ headers: { references: "<other@mail> <spike-1@mail.gatherer>" } }),
      [spike({ rfc822_message_id: "spike-1@mail.gatherer" })],
    );
    expect(hit?.id).toBe("spike-1");
  });

  it("matches on in-reply-to with angle brackets on both sides", () => {
    const hit = matchSpike(
      input({ headers: { "in-reply-to": "<spike-1@mail.gatherer>" } }),
      [spike({ rfc822_message_id: "<spike-1@mail.gatherer>" })],
    );
    expect(hit?.id).toBe("spike-1");
  });

  it("matches on normalized subject", () => {
    const hit = matchSpike(
      input({ headers: { subject: "RE: Re: Quick   question" } }),
      [spike({ subject: "Quick question" })],
    );
    expect(hit?.id).toBe("spike-1");
  });

  it("returns the newest spike when several match", () => {
    const older = spike({ id: "older", created_at: "2025-12-01T00:00:00.000Z" });
    const newer = spike({ id: "newer", created_at: "2026-02-01T00:00:00.000Z" });
    const hit = matchSpike(input({ threadId: "thread-1" }), [older, newer]);
    expect(hit?.id).toBe("newer");
  });

  it("returns null when nothing matches", () => {
    const hit = matchSpike(
      input({
        threadId: "thread-9",
        headers: { subject: "Totally different", references: "<other@mail>" },
        snippet: "nothing useful",
      }),
      [spike()],
    );
    expect(hit).toBeNull();
  });

  it("returns null when there are no spikes", () => {
    expect(matchSpike(input({ threadId: "thread-1" }), [])).toBeNull();
  });

  it("ignores non reply/bounce kinds", () => {
    expect(matchSpike(input({ kind: "unsubscribe", threadId: "thread-1" }), [spike()])).toBeNull();
    expect(matchSpike(input({ kind: "own", threadId: "thread-1" }), [spike()])).toBeNull();
    expect(matchSpike(input({ kind: "ignore", threadId: "thread-1" }), [spike()])).toBeNull();
  });

  it("reads header names case-insensitively", () => {
    const hit = matchSpike(
      input({ headers: { References: "<spike-1@mail.gatherer>" } }),
      [spike()],
    );
    expect(hit?.id).toBe("spike-1");
  });
});
