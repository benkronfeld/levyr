import { describe, expect, it } from "vitest";

import { sequenceRecipientOverrideSchema } from "./schema";

const LEAD_ID = "33333333-3333-4333-8333-333333333333";

function override(overrides: Record<string, unknown> = {}) {
  return {
    step_position: 0,
    lead_id: LEAD_ID,
    subject: "A personal note",
    body: "<p>Hi there</p>",
    ...overrides,
  };
}

describe("sequenceRecipientOverrideSchema", () => {
  it("accepts a subject and body for one recipient", () => {
    const parsed = sequenceRecipientOverrideSchema.parse(override());

    expect(parsed).toEqual({
      step_position: 0,
      lead_id: LEAD_ID,
      subject: "A personal note",
      body: "<p>Hi there</p>",
    });
  });

  it("defaults omitted fields to null", () => {
    const parsed = sequenceRecipientOverrideSchema.parse({
      step_position: 1,
      lead_id: LEAD_ID,
    });

    expect(parsed.subject).toBeNull();
    expect(parsed.body).toBeNull();
  });

  it("allows clearing just one field", () => {
    const parsed = sequenceRecipientOverrideSchema.parse(
      override({ subject: null }),
    );

    expect(parsed.subject).toBeNull();
    expect(parsed.body).toBe("<p>Hi there</p>");
  });

  it("rejects a multi-line subject", () => {
    expect(
      sequenceRecipientOverrideSchema.safeParse(
        override({ subject: "one\ntwo" }),
      ).success,
    ).toBe(false);
  });

  it("allows a rendered subject up to 250 characters", () => {
    expect(
      sequenceRecipientOverrideSchema.safeParse(
        override({ subject: "a".repeat(250) }),
      ).success,
    ).toBe(true);
    expect(
      sequenceRecipientOverrideSchema.safeParse(
        override({ subject: "a".repeat(251) }),
      ).success,
    ).toBe(false);
  });

  it("rejects a body with no visible content", () => {
    expect(
      sequenceRecipientOverrideSchema.safeParse(override({ body: "<p> </p>" }))
        .success,
    ).toBe(false);
  });

  it("rejects a negative step position", () => {
    expect(
      sequenceRecipientOverrideSchema.safeParse(
        override({ step_position: -1 }),
      ).success,
    ).toBe(false);
  });
});
