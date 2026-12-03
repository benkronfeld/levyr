import { describe, expect, it } from "vitest";

import { writingCheckRequestSchema, writingSuggestionSchema } from "./schema";

const VALID = {
  subject: "Quick question",
  body: "<p>Hi there.</p>",
  tone: "formal" as const,
};

describe("writingCheckRequestSchema", () => {
  it("accepts a blank subject and a written body", () => {
    const parsed = writingCheckRequestSchema.safeParse({
      ...VALID,
      subject: "  ",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.subject).toBe("");
  });

  it("rejects a multi-line or over-long subject", () => {
    expect(
      writingCheckRequestSchema.safeParse({ ...VALID, subject: "a\nb" }).success,
    ).toBe(false);
    expect(
      writingCheckRequestSchema.safeParse({
        ...VALID,
        subject: "x".repeat(201),
      }).success,
    ).toBe(false);
  });

  it("rejects an empty body", () => {
    expect(
      writingCheckRequestSchema.safeParse({ ...VALID, body: "<p></p>" }).success,
    ).toBe(false);
  });

  it("rejects an over-long body", () => {
    expect(
      writingCheckRequestSchema.safeParse({
        ...VALID,
        body: `<p>${"x".repeat(20_000)}</p>`,
      }).success,
    ).toBe(false);
  });

  it("rejects an unknown tone", () => {
    expect(
      writingCheckRequestSchema.safeParse({ ...VALID, tone: "playful" }).success,
    ).toBe(false);
  });
});

describe("writingSuggestionSchema", () => {
  it("accepts the model's subject and body strings", () => {
    expect(
      writingSuggestionSchema.safeParse({ subject: "Hi", body: "<p>Hi.</p>" })
        .success,
    ).toBe(true);
  });
});
