import { describe, expect, it } from "vitest";

import {
  companyCreateSchema,
  companyListQuerySchema,
  companyTagSchema,
  companyUpdateSchema,
  tagCreateSchema,
} from "./schema";

const LIST_ID = "44444444-4444-4444-8444-444444444444";
const TAG_ID = "55555555-5555-4555-8555-555555555555";

function parseCreate(overrides: Record<string, unknown> = {}) {
  const parsed = companyCreateSchema.safeParse({
    name: "Acme",
    list_id: LIST_ID,
    ...overrides,
  });
  if (!parsed.success) throw new Error("fixture should be valid");
  return parsed.data;
}

describe("companyCreateSchema", () => {
  it("trims the name and defaults optional fields to null", () => {
    const parsed = parseCreate({ name: "  Acme  " });

    expect(parsed.name).toBe("Acme");
    expect(parsed.website).toBeNull();
    expect(parsed.location).toBeNull();
    expect(parsed.size).toBeNull();
  });

  it("rejects blank, multiline, and oversized names", () => {
    expect(
      companyCreateSchema.safeParse({ name: "  ", list_id: LIST_ID }).success,
    ).toBe(false);
    expect(
      companyCreateSchema.safeParse({ name: "Acme\nCorp", list_id: LIST_ID })
        .success,
    ).toBe(false);
    expect(
      companyCreateSchema.safeParse({
        name: "a".repeat(201),
        list_id: LIST_ID,
      }).success,
    ).toBe(false);
  });

  it("normalizes websites and accepts empty or null", () => {
    expect(parseCreate({ website: "acme.com" }).website).toBe("https://acme.com/");
    expect(parseCreate({ website: "" }).website).toBeNull();
    expect(parseCreate({ website: null }).website).toBeNull();
    expect(
      companyCreateSchema.safeParse({
        name: "Acme",
        website: "ftp://acme.com",
        list_id: LIST_ID,
      }).success,
    ).toBe(false);
  });

  it("trims location and size, mapping empty strings to null", () => {
    const parsed = parseCreate({
      location: "  New York, NY  ",
      size: "  10-50  ",
    });
    expect(parsed.location).toBe("New York, NY");
    expect(parsed.size).toBe("10-50");
    expect(parseCreate({ location: "", size: "" })).toMatchObject({
      location: null,
      size: null,
    });
    expect(parseCreate({ location: null, size: null })).toMatchObject({
      location: null,
      size: null,
    });
  });

  it("bounds location and size", () => {
    expect(
      companyCreateSchema.safeParse({
        name: "Acme",
        location: "a".repeat(201),
        list_id: LIST_ID,
      }).success,
    ).toBe(false);
    expect(
      companyCreateSchema.safeParse({
        name: "Acme",
        size: "a".repeat(101),
        list_id: LIST_ID,
      }).success,
    ).toBe(false);
  });

  it("requires a valid list id", () => {
    expect(companyCreateSchema.safeParse({ name: "Acme" }).success).toBe(false);
    expect(
      companyCreateSchema.safeParse({ name: "Acme", list_id: "nope" }).success,
    ).toBe(false);
  });
});

describe("companyUpdateSchema", () => {
  it("accepts an empty patch", () => {
    expect(companyUpdateSchema.safeParse({}).success).toBe(true);
  });

  it("keeps omitted fields undefined and normalizes provided ones", () => {
    const parsed = companyUpdateSchema.safeParse({ location: "" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.location).toBeNull();
      expect(parsed.data.name).toBeUndefined();
      expect(parsed.data.website).toBeUndefined();
    }
  });

  it("does not accept list membership", () => {
    const parsed = companyUpdateSchema.safeParse({ name: "Acme", list_id: LIST_ID });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect("list_id" in parsed.data).toBe(false);
  });

  it("validates provided fields", () => {
    expect(companyUpdateSchema.safeParse({ name: "  " }).success).toBe(false);
    expect(companyUpdateSchema.safeParse({ website: "ftp://x" }).success).toBe(
      false,
    );
    expect(companyUpdateSchema.safeParse({ size: "a".repeat(101) }).success).toBe(
      false,
    );
  });
});

describe("companyListQuerySchema", () => {
  it("applies pagination defaults", () => {
    const parsed = companyListQuerySchema.safeParse({ list_id: LIST_ID });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.page).toBe(1);
      expect(parsed.data.page_size).toBe(50);
      expect(parsed.data.q).toBeUndefined();
    }
  });

  it("coerces string pagination values and trims the search term", () => {
    const parsed = companyListQuerySchema.safeParse({
      list_id: LIST_ID,
      q: "  acme  ",
      page: "3",
      page_size: "10",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.q).toBe("acme");
      expect(parsed.data.page).toBe(3);
      expect(parsed.data.page_size).toBe(10);
    }
  });

  it("validates the list id and bounds", () => {
    expect(companyListQuerySchema.safeParse({ list_id: "nope" }).success).toBe(
      false,
    );
    expect(
      companyListQuerySchema.safeParse({ list_id: LIST_ID, q: "a".repeat(101) })
        .success,
    ).toBe(false);
    expect(
      companyListQuerySchema.safeParse({ list_id: LIST_ID, page: 0 }).success,
    ).toBe(false);
    expect(
      companyListQuerySchema.safeParse({ list_id: LIST_ID, page_size: 101 })
        .success,
    ).toBe(false);
  });
});

describe("tagCreateSchema", () => {
  it("normalizes the name", () => {
    const parsed = tagCreateSchema.safeParse({ name: "  Acme   Corp  " });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.name).toBe("Acme Corp");
  });

  it("rejects blank, multiline, control, and oversized names", () => {
    expect(tagCreateSchema.safeParse({ name: "" }).success).toBe(false);
    expect(tagCreateSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(tagCreateSchema.safeParse({ name: "Acme\nCorp" }).success).toBe(false);
    expect(tagCreateSchema.safeParse({ name: "Acme\u0000" }).success).toBe(false);
    expect(tagCreateSchema.safeParse({ name: "a".repeat(51) }).success).toBe(
      false,
    );
    expect(tagCreateSchema.safeParse({ name: "a".repeat(50) }).success).toBe(true);
  });
});

describe("companyTagSchema", () => {
  it("requires a uuid tag id", () => {
    expect(companyTagSchema.safeParse({ tag_id: TAG_ID }).success).toBe(true);
    expect(companyTagSchema.safeParse({ tag_id: "nope" }).success).toBe(false);
    expect(companyTagSchema.safeParse({}).success).toBe(false);
  });
});
