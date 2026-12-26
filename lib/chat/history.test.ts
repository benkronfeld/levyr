import { describe, expect, it } from "vitest";

import {
  appendExchange,
  CHAT_STORED_TURNS,
  CHAT_TITLE_MAX_CHARS,
  chatTitle,
  type StoredTurn,
} from "./history";

describe("chatTitle", () => {
  it("puts the question on one line", () => {
    expect(chatTitle("  Who is\n in   Boston? ")).toBe("Who is in Boston?");
  });

  it("shortens a long question", () => {
    const title = chatTitle("a".repeat(200));
    expect(title).toHaveLength(CHAT_TITLE_MAX_CHARS);
    expect(title.endsWith("…")).toBe(true);
  });
});

describe("appendExchange", () => {
  it("adds the question and the answer, with actions only when there are any", () => {
    expect(appendExchange([], "Q", "A", [])).toEqual([
      { role: "user", content: "Q" },
      { role: "assistant", content: "A" },
    ]);
    expect(appendExchange([], "Q", "A", ["Made a list"])[1]).toEqual({
      role: "assistant",
      content: "A",
      actions: ["Made a list"],
    });
  });

  it("drops the oldest exchange once the chat is full", () => {
    let turns: StoredTurn[] = [];
    for (let i = 0; i <= CHAT_STORED_TURNS / 2; i += 1) {
      turns = appendExchange(turns, `q${i}`, `a${i}`, []);
    }
    expect(turns).toHaveLength(CHAT_STORED_TURNS);
    expect(turns[0]).toEqual({ role: "user", content: "q1" });
  });
});
