import { describe, expect, it } from "vitest";

import {
  CHAT_SUGGESTION_MAX_CHARS,
  nextSuggestions,
  splitSuggestions,
} from "./suggestions";

describe("splitSuggestions", () => {
  it("takes the block off the answer and tidies each line", () => {
    expect(
      splitSuggestions(
        'Boston, MA.\n\n[[NEXT]]\n1. Who else is in Boston?\n- "Where does Jane work?"\n* Draft a note to Jane\nA fourth one',
      ),
    ).toEqual({
      answer: "Boston, MA.",
      suggestions: [
        "Who else is in Boston?",
        "Where does Jane work?",
        "Draft a note to Jane",
      ],
    });
  });

  it("drops long, repeated and impossible suggestions", () => {
    const long = "x".repeat(CHAT_SUGGESTION_MAX_CHARS + 1);
    expect(
      splitSuggestions(
        `Done.\n[[NEXT]]\n${long}\nSend it to Jane\nFind new leads\nWho is Bo?\nWho is Bo?`,
      ),
    ).toEqual({ answer: "Done.", suggestions: ["Who is Bo?"] });
  });

  it("drops changes when read only", () => {
    const reply = "Hi.\n[[NEXT]]\nTag Jane as a mentor";
    expect(splitSuggestions(reply).suggestions).toHaveLength(1);
    expect(splitSuggestions(reply, { readOnly: true })).toEqual({
      answer: "Hi.",
    });
  });

  it("leaves a reply without a block, or with a cut marker, clean", () => {
    expect(splitSuggestions("Boston.")).toEqual({ answer: "Boston." });
    expect(splitSuggestions("Boston.\n\n[[NE")).toEqual({ answer: "Boston." });
  });
});

describe("nextSuggestions", () => {
  const exchange = (question: string, suggestions?: string[]) => [
    { role: "user" as const, content: question },
    { role: "assistant" as const, content: "Here.", suggestions },
  ];

  it.each([
    "Which replies do I still need to answer?",
    "Draft a follow-up email",
    "How are my sequences performing?",
    "Find founder contacts New York",
    "Which companies are hiring interns?",
    "Hello",
  ])("always gives three one-line follow-ups for %s", (question) => {
    const result = nextSuggestions(exchange(question));
    expect(new Set(result).size).toBe(3);
    expect(result.map((s) => s.endsWith("?"))).toEqual([false, true, false]);
    expect(result).not.toContain(question);
    for (const suggestion of result) {
      expect(suggestion.length).toBeLessThanOrEqual(CHAT_SUGGESTION_MAX_CHARS);
    }
  });

  it("follows the topic of the last question", () => {
    expect(nextSuggestions(exchange("Any new replies?"))[1]).toBe(
      "Which replies are still unread?",
    );
  });

  it("puts the model's own first and fills the rest", () => {
    const result = nextSuggestions(exchange("Hello", ["Who is Bo?"]));
    expect(result).toHaveLength(3);
    expect(result[1]).toBe("Who is Bo?");
  });
});
