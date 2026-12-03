import { describe, expect, it } from "vitest";

import {
  leadCreateSchema,
  leadListQuerySchema,
  leadUpdateSchema,
} from "./schema";

const LIST_A = "11111111-1111-4111-8111-111111111111";
const LIST_B = "22222222-2222-4222-8222-222222222222";

function parseCreate(overrides: Record<string, unknown> = {}) {
  const parsed = leadCreateSchema.safeParse({
    full_name: "Ben Kronfeld",
    email: "ben@example.com",
    list_ids: [LIST_A],
    ...overrides,
  });
  if (!parsed.success) throw new Error("fixture should be valid");
  return parsed.data;
}

describe("leadCreateSchema", () => {
  it("trims the name and normalizes the email", () => {
    const parsed = parseCreate({
      full_name: "  Ben Kronfeld  ",
      email: "  Ben@Example.COM  ",
    });

    expect(parsed.full_name).toBe("Ben Kronfeld");
    expect(parsed.email).toBe("ben@example.com");
  });

  it("defaults optional text, URL, and priority fields to null", () => {
    const parsed = parseCreate();

    expect(parsed.linkedin_url).toBeNull();
    expect(parsed.company).toBeNull();
    expect(parsed.job_title).toBeNull();
    expect(parsed.location).toBeNull();
    expect(parsed.priority).toBeNull();
  });

  it("accepts only low, medium, or high as a priority", () => {
    expect(parseCreate({ priority: "low" }).priority).toBe("low");
    expect(parseCreate({ priority: "medium" }).priority).toBe("medium");
    expect(parseCreate({ priority: "high" }).priority).toBe("high");
    expect(parseCreate({ priority: null }).priority).toBeNull();
    expect(
      leadCreateSchema.safeParse({
        full_name: "Ben",
        email: "a@b.com",
        priority: "urgent",
        list_ids: [LIST_A],
      }).success,
    ).toBe(false);
  });

  it("rejects blank, multiline, and oversized names", () => {
    expect(leadCreateSchema.safeParse({ full_name: "  ", email: "a@b.com", list_ids: [LIST_A] }).success).toBe(false);
    expect(leadCreateSchema.safeParse({ full_name: "Ben\nKronfeld", email: "a@b.com", list_ids: [LIST_A] }).success).toBe(false);
    expect(
      leadCreateSchema.safeParse({
        full_name: "a".repeat(201),
        email: "a@b.com",
        list_ids: [LIST_A],
      }).success,
    ).toBe(false);
  });

  it("rejects invalid and oversized emails", () => {
    expect(leadCreateSchema.safeParse({ full_name: "Ben", email: "not-an-email", list_ids: [LIST_A] }).success).toBe(false);
    expect(
      leadCreateSchema.safeParse({
        full_name: "Ben",
        email: `${"a".repeat(310)}@example.com`,
        list_ids: [LIST_A],
      }).success,
    ).toBe(false);
  });

  it("treats a missing, blank, or null email as no email", () => {
    expect(parseCreate({ email: undefined }).email).toBeNull();
    expect(parseCreate({ email: "   " }).email).toBeNull();
    expect(parseCreate({ email: null }).email).toBeNull();
  });

  it("normalizes linkedin URLs and accepts null or empty", () => {
    expect(parseCreate({ linkedin_url: "linkedin.com/in/ben" }).linkedin_url).toBe(
      "https://linkedin.com/in/ben",
    );
    expect(parseCreate({ linkedin_url: "" }).linkedin_url).toBeNull();
    expect(parseCreate({ linkedin_url: null }).linkedin_url).toBeNull();
    expect(
      leadCreateSchema.safeParse({
        full_name: "Ben",
        email: "a@b.com",
        linkedin_url: "ftp://example.com",
        list_ids: [LIST_A],
      }).success,
    ).toBe(false);
  });

  it("trims company, job title, and location, mapping empty strings to null", () => {
    const parsed = parseCreate({
      company: "  Acme  ",
      job_title: "  Founder  ",
      location: "  Boston, MA  ",
    });
    expect(parsed.company).toBe("Acme");
    expect(parsed.job_title).toBe("Founder");
    expect(parsed.location).toBe("Boston, MA");

    expect(
      parseCreate({ company: "", job_title: "", location: "" }),
    ).toMatchObject({
      company: null,
      job_title: null,
      location: null,
    });

    expect(
      parseCreate({ company: null, job_title: null, location: null }),
    ).toMatchObject({
      company: null,
      job_title: null,
      location: null,
    });
  });

  it("rejects multiline or oversized company fields", () => {
    expect(
      leadCreateSchema.safeParse({
        full_name: "Ben",
        email: "a@b.com",
        company: "Acme\nCorp",
        list_ids: [LIST_A],
      }).success,
    ).toBe(false);
    expect(
      leadCreateSchema.safeParse({
        full_name: "Ben",
        email: "a@b.com",
        job_title: "a".repeat(201),
        list_ids: [LIST_A],
      }).success,
    ).toBe(false);
    expect(
      leadCreateSchema.safeParse({
        full_name: "Ben",
        email: "a@b.com",
        location: "Boston\nMA",
        list_ids: [LIST_A],
      }).success,
    ).toBe(false);
    expect(
      leadCreateSchema.safeParse({
        full_name: "Ben",
        email: "a@b.com",
        location: "a".repeat(201),
        list_ids: [LIST_A],
      }).success,
    ).toBe(false);
  });

  it("requires between 1 and 50 unique list ids", () => {
    expect(
      leadCreateSchema.safeParse({ full_name: "Ben", email: "a@b.com", list_ids: [] }).success,
    ).toBe(false);
    expect(
      leadCreateSchema.safeParse({
        full_name: "Ben",
        email: "a@b.com",
        list_ids: Array.from({ length: 51 }, (_, index) =>
          `${String(index).padStart(8, "0")}-0000-4000-8000-000000000000`,
        ),
      }).success,
    ).toBe(false);
    expect(
      leadCreateSchema.safeParse({
        full_name: "Ben",
        email: "a@b.com",
        list_ids: [LIST_A, LIST_A],
      }).success,
    ).toBe(false);
    expect(
      leadCreateSchema.safeParse({
        full_name: "Ben",
        email: "a@b.com",
        list_ids: ["not-a-uuid"],
      }).success,
    ).toBe(false);
    expect(
      leadCreateSchema.safeParse({ full_name: "Ben", email: "a@b.com" }).success,
    ).toBe(false);
    expect(parseCreate({ list_ids: [LIST_A, LIST_B] }).list_ids).toEqual([
      LIST_A,
      LIST_B,
    ]);
  });
});

describe("leadUpdateSchema", () => {
  it("accepts an empty patch", () => {
    const parsed = leadUpdateSchema.safeParse({});
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toEqual({});
  });

  it("keeps omitted fields undefined but normalizes provided ones", () => {
    const parsed = leadUpdateSchema.safeParse({ company: "" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.company).toBeNull();
      expect(parsed.data.job_title).toBeUndefined();
      expect(parsed.data.location).toBeUndefined();
      expect(parsed.data.linkedin_url).toBeUndefined();
    }
  });

  it("still rejects an empty list_ids array", () => {
    expect(leadUpdateSchema.safeParse({ list_ids: [] }).success).toBe(false);
    expect(leadUpdateSchema.safeParse({ list_ids: [LIST_A] }).success).toBe(true);
  });

  it("accepts a priority value or null but leaves it untouched when omitted", () => {
    const set = leadUpdateSchema.safeParse({ priority: "high" });
    expect(set.success).toBe(true);
    if (set.success) expect(set.data.priority).toBe("high");

    const cleared = leadUpdateSchema.safeParse({ priority: null });
    expect(cleared.success).toBe(true);
    if (cleared.success) expect(cleared.data.priority).toBeNull();

    const omitted = leadUpdateSchema.safeParse({ full_name: "Ben" });
    expect(omitted.success).toBe(true);
    if (omitted.success) expect(omitted.data.priority).toBeUndefined();

    expect(leadUpdateSchema.safeParse({ priority: "urgent" }).success).toBe(
      false,
    );
  });

  it("applies the same field rules as create", () => {
    expect(leadUpdateSchema.safeParse({ full_name: "  " }).success).toBe(false);
    expect(leadUpdateSchema.safeParse({ email: "nope" }).success).toBe(false);
    expect(leadUpdateSchema.safeParse({ linkedin_url: "ftp://x" }).success).toBe(
      false,
    );
  });

  it("clears the email on blank or null but leaves it untouched when omitted", () => {
    const blank = leadUpdateSchema.safeParse({ email: "  " });
    expect(blank.success).toBe(true);
    if (blank.success) expect(blank.data.email).toBeNull();

    const cleared = leadUpdateSchema.safeParse({ email: null });
    expect(cleared.success).toBe(true);
    if (cleared.success) expect(cleared.data.email).toBeNull();

    const omitted = leadUpdateSchema.safeParse({ full_name: "Ben" });
    expect(omitted.success).toBe(true);
    if (omitted.success) expect(omitted.data.email).toBeUndefined();
  });
});

describe("leadListQuerySchema", () => {
  it("applies pagination defaults", () => {
    const parsed = leadListQuerySchema.safeParse({ list_id: LIST_A });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({
        list_id: LIST_A,
        q: undefined,
        page: 1,
        page_size: 50,
      });
    }
  });

  it("coerces string pagination values", () => {
    const parsed = leadListQuerySchema.safeParse({
      list_id: LIST_A,
      q: "  acme  ",
      page: "2",
      page_size: "25",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.q).toBe("acme");
      expect(parsed.data.page).toBe(2);
      expect(parsed.data.page_size).toBe(25);
    }
  });

  it("validates the list id, search length, and page bounds", () => {
    expect(leadListQuerySchema.safeParse({ list_id: "nope" }).success).toBe(false);
    expect(
      leadListQuerySchema.safeParse({ list_id: LIST_A, q: "a".repeat(101) })
        .success,
    ).toBe(false);
    expect(
      leadListQuerySchema.safeParse({ list_id: LIST_A, page: 0 }).success,
    ).toBe(false);
    expect(
      leadListQuerySchema.safeParse({ list_id: LIST_A, page_size: 101 }).success,
    ).toBe(false);
  });
});
