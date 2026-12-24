import { describe, expect, it } from "vitest";

import { latestReplyPerThread } from "./threads";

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
