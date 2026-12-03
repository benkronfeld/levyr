import { describe, expect, it } from "vitest";

import {
  templateCreateSchema,
  templateOrderSchema,
  templatePreviewSchema,
  templateSampleLeadSchema,
  templateUpdateSchema,
} from "./schema";

const valid = {
  name: "Intro",
  subject: "Quick question",
  body: "Hi {{first_name|there}},",
};

describe("templateCreateSchema", () => {
  it("trims name and subject and preserves a multiline body", () => {
    const parsed = templateCreateSchema.parse({
      name: "  Intro  ",
      subject: "  Quick question  ",
      body: "  Hi {{first_name}},\n\nSecond line.  ",
    });

    expect(parsed.name).toBe("Intro");
    expect(parsed.subject).toBe("Quick question");
    expect(parsed.body).toBe("Hi {{first_name}},\n\nSecond line.");
  });

  it("rejects blank name and body but stores a blank subject as null", () => {
    for (const field of ["name", "body"] as const) {
      expect(
        templateCreateSchema.safeParse({ ...valid, [field]: "   " }).success,
      ).toBe(false);
    }

    const parsed = templateCreateSchema.parse({
      ...valid,
      subject: "   ",
    });
    expect(parsed.subject).toBeNull();
  });

  it("accepts a missing subject for follow-up templates", () => {
    const parsed = templateCreateSchema.parse({
      name: valid.name,
      body: valid.body,
    });
    expect(parsed.subject).toBeNull();
  });

  it("rejects an empty composer document and accepts text or an image", () => {
    expect(
      templateCreateSchema.safeParse({ ...valid, body: "<p></p>" }).success,
    ).toBe(false);
    expect(
      templateCreateSchema.safeParse({ ...valid, body: "<p>Hello</p>" }).success,
    ).toBe(true);
    expect(
      templateCreateSchema.safeParse({
        ...valid,
        body: '<p><img src="https://example.com/a.png"></p>',
      }).success,
    ).toBe(true);
  });

  it("rejects a multiline or overlong name", () => {
    expect(
      templateCreateSchema.safeParse({ ...valid, name: "Intro\nTwo" }).success,
    ).toBe(false);
    expect(
      templateCreateSchema.safeParse({ ...valid, name: "a".repeat(201) })
        .success,
    ).toBe(false);
    expect(
      templateCreateSchema.safeParse({ ...valid, name: "a".repeat(200) }).success,
    ).toBe(true);
  });

  it("rejects a multiline or overlong subject", () => {
    expect(
      templateCreateSchema.safeParse({ ...valid, subject: "One\nTwo" }).success,
    ).toBe(false);
    expect(
      templateCreateSchema.safeParse({ ...valid, subject: "a".repeat(201) })
        .success,
    ).toBe(false);
  });

  it("bounds the body at 20,000 characters", () => {
    expect(
      templateCreateSchema.safeParse({ ...valid, body: "a".repeat(20_000) })
        .success,
    ).toBe(true);
    expect(
      templateCreateSchema.safeParse({ ...valid, body: "a".repeat(20_001) })
        .success,
    ).toBe(false);
  });
});

describe("templateUpdateSchema", () => {
  it("accepts a single-field patch and leaves other fields undefined", () => {
    const parsed = templateUpdateSchema.parse({ subject: "New subject" });

    expect(parsed.subject).toBe("New subject");
    expect(parsed.name).toBeUndefined();
    expect(parsed.body).toBeUndefined();
  });

  it("rejects an empty patch", () => {
    expect(templateUpdateSchema.safeParse({}).success).toBe(false);
  });

  it("applies the same field rules as create", () => {
    expect(templateUpdateSchema.safeParse({ name: "  " }).success).toBe(false);
    expect(templateUpdateSchema.safeParse({ subject: "a\nb" }).success).toBe(
      false,
    );
    expect(
      templateUpdateSchema.safeParse({ body: "a".repeat(20_001) }).success,
    ).toBe(false);
  });

  it("clears the subject when a patch is blank", () => {
    const parsed = templateUpdateSchema.parse({ subject: "   " });
    expect(parsed.subject).toBeNull();
  });
});

describe("templatePreviewSchema", () => {
  it("accepts subject and body without a sample lead", () => {
    const parsed = templatePreviewSchema.parse({
      subject: "Hi {{first_name}}",
      body: "Body",
    });

    expect(parsed.sample_lead).toBeUndefined();
  });

  it("accepts a null sample lead, which the route treats as the default", () => {
    const parsed = templatePreviewSchema.parse({
      subject: "Hi",
      body: "Body",
      sample_lead: null,
    });

    expect(parsed.sample_lead).toBeNull();
  });

  it("allows blank subject and body for a partial draft", () => {
    const parsed = templatePreviewSchema.parse({ subject: "", body: "" });

    expect(parsed.subject).toBe("");
    expect(parsed.body).toBe("");
  });

  it("still caps lengths and rejects a multiline subject", () => {
    expect(
      templatePreviewSchema.safeParse({ subject: "a\nb", body: "" }).success,
    ).toBe(false);
    expect(
      templatePreviewSchema.safeParse({ subject: "a".repeat(201), body: "" })
        .success,
    ).toBe(false);
    expect(
      templatePreviewSchema.safeParse({ subject: "", body: "a".repeat(20_001) })
        .success,
    ).toBe(false);
  });
});

describe("templateSampleLeadSchema", () => {
  it("accepts partial, null, and undefined values", () => {
    const parsed = templateSampleLeadSchema.parse({
      full_name: "Jordan Ellis",
      company: null,
      job_title: undefined,
    });

    expect(parsed.full_name).toBe("Jordan Ellis");
    expect(parsed.company).toBeNull();
    expect(parsed.job_title).toBeUndefined();
  });

  it("strips unknown keys", () => {
    const parsed = templateSampleLeadSchema.parse({
      full_name: "Jordan Ellis",
      nickname: "Jordy",
    });

    expect(parsed).toEqual({ full_name: "Jordan Ellis" });
  });

  it("accepts a bare domain for website without normalization", () => {
    const parsed = templateSampleLeadSchema.parse({
      website: "northwindlabs.com",
    });

    expect(parsed.website).toBe("northwindlabs.com");
  });

  it("rejects multiline sample values", () => {
    expect(
      templateSampleLeadSchema.safeParse({ company: "One\nTwo" }).success,
    ).toBe(false);
  });
});

describe("templateOrderSchema", () => {
  const idA = "0b5c2a4e-4c8f-4a5b-9f0e-2d1c3b4a5e6f";
  const idB = "1c6d3b5f-5d9a-4b6c-8a1f-3e2d4c5b6a7f";

  it("accepts a complete, unique order", () => {
    expect(templateOrderSchema.safeParse({ ids: [idB, idA] }).success).toBe(
      true,
    );
  });

  it("rejects an empty, repeated, or malformed order", () => {
    expect(templateOrderSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(templateOrderSchema.safeParse({ ids: [idA, idA] }).success).toBe(
      false,
    );
    expect(
      templateOrderSchema.safeParse({ ids: [idA, "not-a-uuid"] }).success,
    ).toBe(false);
  });
});
