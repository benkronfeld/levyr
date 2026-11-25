import { describe, expect, it } from "vitest";

import { finderAddSchema, finderSearchSchema } from "./schema";

describe("finderSearchSchema", () => {
  it("normalizes the name and domain", () => {
    const parsed = finderSearchSchema.safeParse({
      full_name: "  Jane   Doe ",
      domain: "https://www.Acme.com/team",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toEqual({ full_name: "Jane Doe", domain: "acme.com" });
    }
  });

  it("rejects a missing or unusable domain", () => {
    const missing = finderSearchSchema.safeParse({
      full_name: "Jane Doe",
      domain: "",
    });
    expect(missing.success).toBe(false);

    const bare = finderSearchSchema.safeParse({
      full_name: "Jane Doe",
      domain: "acme",
    });
    expect(bare.success).toBe(false);
    if (!bare.success) {
      expect(bare.error.flatten().fieldErrors.domain?.[0]).toBe(
        "Enter a company domain like acme.com.",
      );
    }
  });

  it("rejects a multi-line name", () => {
    const parsed = finderSearchSchema.safeParse({
      full_name: "Jane\nDoe",
      domain: "acme.com",
    });
    expect(parsed.success).toBe(false);
  });
});

describe("finderAddSchema", () => {
  const LIST_ID = "11111111-1111-4111-8111-111111111111";
  const OTHER_LIST_ID = "22222222-2222-4222-8222-222222222222";

  it("accepts one or more UUID list ids", () => {
    expect(finderAddSchema.safeParse({ list_ids: [LIST_ID] }).success).toBe(
      true,
    );
    expect(
      finderAddSchema.safeParse({ list_ids: [LIST_ID, OTHER_LIST_ID] }).success,
    ).toBe(true);
  });

  it("requires at least one list", () => {
    expect(finderAddSchema.safeParse({ list_ids: [] }).success).toBe(false);
    expect(finderAddSchema.safeParse({}).success).toBe(false);
  });

  it("rejects a non-UUID or repeated list id", () => {
    expect(finderAddSchema.safeParse({ list_ids: ["nope"] }).success).toBe(
      false,
    );
    expect(
      finderAddSchema.safeParse({ list_ids: [LIST_ID, LIST_ID] }).success,
    ).toBe(false);
  });
});
