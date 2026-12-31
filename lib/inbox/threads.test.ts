import { describe, expect, it } from "vitest";

import { latestReplyPerThread, orderByLatestActivity } from "./threads";

function reply(threadId: string, id: string) {
  return { threadId, id };
}

describe("latestReplyPerThread", () => {
  it("keeps only the newest reply per thread, in order", () => {
    const rows = [
      reply("thread-a", "a3"),
      reply("thread-b", "b2"),
      reply("thread-a", "a2"),
      reply("thread-b", "b1"),
      reply("thread-a", "a1"),
    ];

    expect(latestReplyPerThread(rows)).toEqual([
      reply("thread-a", "a3"),
      reply("thread-b", "b2"),
    ]);
  });

  it("keeps a single row for a single-reply thread", () => {
    const rows = [reply("thread-a", "a1")];

    expect(latestReplyPerThread(rows)).toEqual(rows);
  });

  it("returns an empty list unchanged", () => {
    expect(latestReplyPerThread([])).toEqual([]);
  });

  it("does not mutate the input", () => {
    const rows = [reply("thread-a", "a2"), reply("thread-a", "a1")];
    const copy = [...rows];

    latestReplyPerThread(rows);

    expect(rows).toEqual(copy);
  });
});

describe("orderByLatestActivity", () => {
  const older = { threadId: "a", occurredAt: "2026-12-01T00:00:00Z" };
  const newer = { threadId: "b", occurredAt: "2026-12-02T00:00:00Z" };

  it("moves a conversation the owner just answered to the top", () => {
    const sent = new Map([["a", "2026-12-03T00:00:00Z"]]);
    expect(
      orderByLatestActivity([newer, older], sent).map((row) => row.threadId),
    ).toEqual(["a", "b"]);
  });

  it("leaves a newer reply ahead of an older answer", () => {
    const sent = new Map([["a", "2026-12-01T12:00:00Z"]]);
    expect(
      orderByLatestActivity([older, newer], sent).map((row) => row.threadId),
    ).toEqual(["b", "a"]);
  });
});
