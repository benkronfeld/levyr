import { describe, expect, it } from "vitest";

import {
  sequenceAudienceSchema,
  sequenceCreateSchema,
  sequenceLaunchSchema,
  sequencePreviewSchema,
  sequenceSettingsSchema,
  sequenceStepInputSchema,
  sequenceStepsSchema,
  sequenceUpdateSchema,
} from "./schema";

const TEMPLATE_ID = "11111111-1111-4111-8111-111111111111";
const LIST_ID = "22222222-2222-4222-8222-222222222222";
const LEAD_ID = "33333333-3333-4333-8333-333333333333";

function settings(overrides: Record<string, unknown> = {}) {
  return {
    name: "Informational interviews",
    ...overrides,
  };
}

function templateStep(overrides: Record<string, unknown> = {}) {
  return {
    position: 0,
    template_id: TEMPLATE_ID,
    subject_override: null,
    body_override: null,
    days_after_previous: 0,
    ...overrides,
  };
}

describe("sequenceSettingsSchema", () => {
  it("defaults the database-backed fields for a stage-1 draft", () => {
    const parsed = sequenceSettingsSchema.parse(settings());

    expect(parsed).toMatchObject({
      mailbox_id: null,
      window_days: [1, 2, 3, 4, 5, 6, 7],
      window_start: "00:00",
      window_end: "23:59",
      timezone: "America/New_York",
    });
  });

  it("accepts a full settings object", () => {
    const parsed = sequenceSettingsSchema.parse(
      settings({
        mailbox_id: LEAD_ID,
        window_days: [1, 3, 5],
        window_start: "08:30",
        window_end: "16:45:00",
        timezone: "Europe/London",
        audience_list_ids: [LIST_ID],
        audience_lead_ids: [LEAD_ID],
      }),
    );

    expect(parsed.window_days).toEqual([1, 3, 5]);
    expect(parsed.mailbox_id).toBe(LEAD_ID);
  });

  it("accepts weekend sending days and rejects duplicates or none", () => {
    expect(
      sequenceSettingsSchema.safeParse(settings({ window_days: [6] })).success,
    ).toBe(true);
    expect(
      sequenceSettingsSchema.safeParse(settings({ window_days: [7] })).success,
    ).toBe(true);
    expect(
      sequenceSettingsSchema.safeParse(settings({ window_days: [1, 6, 7] }))
        .success,
    ).toBe(true);
    expect(
      sequenceSettingsSchema.safeParse(settings({ window_days: [0] })).success,
    ).toBe(false);
    expect(
      sequenceSettingsSchema.safeParse(settings({ window_days: [8] })).success,
    ).toBe(false);
    expect(
      sequenceSettingsSchema.safeParse(settings({ window_days: [1, 1] })).success,
    ).toBe(false);
    expect(
      sequenceSettingsSchema.safeParse(settings({ window_days: [] })).success,
    ).toBe(false);
  });

  it("rejects malformed times and an inverted window", () => {
    expect(
      sequenceSettingsSchema.safeParse(settings({ window_start: "9:00" }))
        .success,
    ).toBe(false);
    expect(
      sequenceSettingsSchema.safeParse(settings({ window_end: "24:00" })).success,
    ).toBe(false);
    expect(
      sequenceSettingsSchema.safeParse(
        settings({ window_start: "17:00", window_end: "09:00" }),
      ).success,
    ).toBe(false);
    expect(
      sequenceSettingsSchema.safeParse(
        settings({ window_start: "12:00", window_end: "12:00" }),
      ).success,
    ).toBe(false);
  });

  it("validates the timezone", () => {
    expect(
      sequenceSettingsSchema.safeParse(settings({ timezone: "Not/AZone" }))
        .success,
    ).toBe(false);
  });
});

describe("sequenceCreateSchema", () => {
  it("accepts an optional client token", () => {
    expect(sequenceCreateSchema.safeParse(settings()).success).toBe(true);
    expect(
      sequenceCreateSchema.safeParse(
        settings({ client_token: LEAD_ID }),
      ).success,
    ).toBe(true);
    expect(
      sequenceCreateSchema.safeParse(settings({ client_token: "nope" }))
        .success,
    ).toBe(false);
  });
});

describe("sequenceUpdateSchema", () => {
  it("accepts a single field and requires at least one", () => {
    expect(sequenceUpdateSchema.safeParse({ name: "Renamed" }).success).toBe(
      true,
    );
    expect(sequenceUpdateSchema.safeParse({}).success).toBe(false);
  });

  it("checks the window only when both ends are supplied", () => {
    expect(
      sequenceUpdateSchema.safeParse({
        window_start: "17:00",
        window_end: "09:00",
      }).success,
    ).toBe(false);
    expect(
      sequenceUpdateSchema.safeParse({ window_start: "17:00" }).success,
    ).toBe(true);
  });
});

describe("sequenceStepsSchema", () => {
  it("accepts an ordered template step list", () => {
    expect(
      sequenceStepsSchema.safeParse({
        steps: [
          templateStep(),
          templateStep({ position: 1, days_after_previous: 3 }),
        ],
      }).success,
    ).toBe(true);
  });

  it("accepts removal bookkeeping for override remapping", () => {
    const parsed = sequenceStepsSchema.safeParse({
      steps: [templateStep()],
      removed_positions: [2, 2],
      step_count_before: 3,
      step_save_id: "44444444-4444-4444-8444-444444444444",
    });

    expect(parsed.success).toBe(true);
  });

  it("requires the save id whenever positions are removed", () => {
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep()],
        removed_positions: [1],
        step_count_before: 2,
      }).success,
    ).toBe(false);
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep()],
        removed_positions: [1],
        step_count_before: 2,
        step_save_id: "44444444-4444-4444-8444-444444444444",
      }).success,
    ).toBe(true);
  });

  it("accepts a batch save id and rejects a malformed one", () => {
    const saveId = "44444444-4444-4444-8444-444444444444";
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep()],
        step_save_id: saveId,
      }).success,
    ).toBe(true);
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep()],
        step_save_id: "nope",
      }).success,
    ).toBe(false);
  });

  it("rejects removals without the saved step count", () => {
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep()],
        removed_positions: [1],
      }).success,
    ).toBe(false);
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep()],
        step_count_before: 2,
      }).success,
    ).toBe(false);
  });

  it("rejects negative or fractional removed positions", () => {
    for (const position of [-1, 1.5]) {
      expect(
        sequenceStepsSchema.safeParse({
          steps: [templateStep()],
          removed_positions: [position],
          step_count_before: 2,
        }).success,
      ).toBe(false);
    }
  });

  it("requires contiguous positions and a zero-day opener", () => {
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep(), templateStep({ position: 2 })],
      }).success,
    ).toBe(false);
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep({ days_after_previous: 1 })],
      }).success,
    ).toBe(false);
  });

  it("accepts a custom step with subject and body content", () => {
    expect(
      sequenceStepsSchema.safeParse({
        steps: [
          templateStep({
            template_id: null,
            subject_override: "Hello",
            body_override: "<p>Body</p>",
          }),
        ],
      }).success,
    ).toBe(true);
  });

  it("rejects a contentless body override on a template step", () => {
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep({ body_override: "<p></p>" })],
      }).success,
    ).toBe(false);
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep({ body_override: "<p>Visible text</p>" })],
      }).success,
    ).toBe(true);
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep({ body_override: null })],
      }).success,
    ).toBe(true);
  });

  it("rejects an empty custom body and an empty list", () => {
    expect(
      sequenceStepsSchema.safeParse({
        steps: [
          templateStep({
            template_id: null,
            subject_override: "Hello",
            body_override: "<p></p>",
          }),
        ],
      }).success,
    ).toBe(false);
    expect(sequenceStepsSchema.safeParse({ steps: [] }).success).toBe(false);
  });

  it("allows a blank follow-up subject but not a blank opener subject", () => {
    expect(
      sequenceStepsSchema.safeParse({
        steps: [
          templateStep(),
          templateStep({
            position: 1,
            days_after_previous: 3,
            template_id: null,
            subject_override: "   ",
            body_override: "<p>Following up</p>",
          }),
        ],
      }).success,
    ).toBe(true);

    expect(
      sequenceStepsSchema.safeParse({
        steps: [
          templateStep({
            template_id: null,
            subject_override: "",
            body_override: "<p>Opener body</p>",
          }),
        ],
      }).success,
    ).toBe(false);
  });

  it("caps the list at 20 steps and days at 365", () => {
    const steps = Array.from({ length: 21 }, (_, index) =>
      templateStep({
        position: index,
        days_after_previous: index === 0 ? 0 : 1,
      }),
    );
    expect(sequenceStepsSchema.safeParse({ steps }).success).toBe(false);

    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep({ days_after_previous: 0 })],
      }).success,
    ).toBe(true);
    expect(
      sequenceStepsSchema.safeParse({
        steps: [templateStep(), templateStep({ position: 1, days_after_previous: 366 })],
      }).success,
    ).toBe(false);
  });
});

describe("audience, preview, and launch schemas", () => {
  it("requires 1-100 lists", () => {
    expect(
      sequenceAudienceSchema.safeParse({ list_ids: [LIST_ID] }).success,
    ).toBe(true);
    expect(sequenceAudienceSchema.safeParse({ list_ids: [] }).success).toBe(
      false,
    );
  });

  it("requires 1-10,000 leads for preview and launch", () => {
    expect(
      sequencePreviewSchema.safeParse({ lead_ids: [LEAD_ID] }).success,
    ).toBe(true);
    expect(sequenceLaunchSchema.safeParse({ lead_ids: [] }).success).toBe(false);
    expect(
      sequencePreviewSchema.safeParse({
        lead_ids: Array.from({ length: 10_001 }, () => LEAD_ID),
      }).success,
    ).toBe(false);
  });
});

describe("follow-up wait", () => {
  it("rejects a follow-up that waits 0 days", () => {
    const step = {
      position: 1,
      template_id: "11111111-1111-4111-8111-111111111111",
      days_after_previous: 0,
    };
    expect(sequenceStepInputSchema.safeParse(step).success).toBe(false);
    expect(
      sequenceStepInputSchema.safeParse({ ...step, days_after_previous: 1 })
        .success,
    ).toBe(true);
  });
});
