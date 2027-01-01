import { beforeEach, describe, expect, it, vi } from "vitest";

const generateJson = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/engine", () => ({
  generateJson,
  isAiConfigured: () => true,
}));

import { cityOnly, joinCity } from "./city";
import { completeLocation } from "./complete";

describe("cityOnly", () => {
  it.each([
    ["Boston", "Boston"],
    ["San Francisco, United States", "San Francisco"],
    ["New York City", "New York City"],
  ])("finds a lone city in %s", (value, city) => {
    expect(cityOnly(value)).toBe(city);
  });

  it.each([
    "New York",
    "California",
    "CA",
    "Georgia",
    "Canada",
    "UK",
    "Remote",
    "Greater Boston Area",
    "New York. NY",
    "Boston, MA",
    "",
  ])("leaves %s alone", (value) => {
    expect(cityOnly(value)).toBeNull();
  });
});

describe("joinCity", () => {
  it("builds both forms", () => {
    expect(joinCity("Boston", { us_state: "MA", country: null })).toBe("Boston, MA");
    expect(joinCity("Toronto", { us_state: null, country: "Canada" })).toBe("Toronto, Canada");
  });

  it("refuses a region it does not know", () => {
    expect(joinCity("Boston", { us_state: null, country: "Narnia" })).toBeNull();
    expect(joinCity("Boston", { us_state: null, country: null })).toBeNull();
  });
});

describe("completeLocation", () => {
  // A returned mock would be run as a teardown.
  beforeEach(() => {
    generateJson.mockReset();
  });

  it("leaves a typed value that is not a lone city as typed", async () => {
    expect(await completeLocation("Austin, Texas", { unresolved: "keep" })).toBe("Austin, Texas");
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("completes a lone city", async () => {
    generateJson.mockResolvedValue({ us_state: "MA", country: null });
    expect(await completeLocation("Boston", { unresolved: "blank" })).toBe("Boston, MA");
  });

  it("asks nothing about a complete value", async () => {
    expect(await completeLocation("Austin, Texas", { unresolved: "blank" })).toBe("Austin, TX");
    expect(generateJson).not.toHaveBeenCalled();
  });

  it("keeps a typed city and drops a generated one when the model fails", async () => {
    generateJson.mockRejectedValue(new Error("down"));
    expect(await completeLocation("Boston", { unresolved: "keep" })).toBe("Boston");
    expect(await completeLocation("Boston", { unresolved: "blank" })).toBeNull();
  });
});
