import { describe, expect, it } from "vitest";

import { bioRequestSchema } from "./schema";

describe("bioRequestSchema", () => {
  it("defaults to a normal generate", () => {
    expect(bioRequestSchema.parse({})).toEqual({ regenerate: false });
  });

  it("accepts an explicit regenerate flag", () => {
    expect(bioRequestSchema.parse({ regenerate: true })).toEqual({
      regenerate: true,
    });
  });

  it("rejects a non-boolean flag", () => {
    expect(bioRequestSchema.safeParse({ regenerate: "yes" }).success).toBe(
      false,
    );
  });
});
