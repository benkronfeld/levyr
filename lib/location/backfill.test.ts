import { describe, expect, it } from "vitest";

import { planLocationBackfill } from "./backfill";

const plan = (...locations: (string | null)[]) =>
  planLocationBackfill(
    locations.map((location, index) => ({ id: String(index), location })),
  );

describe("planLocationBackfill", () => {
  it("lists a change with the value it replaces", () => {
    expect(plan("New York, New York, United States")).toEqual({
      changes: [
        {
          id: "0",
          from: "New York, New York, United States",
          to: "New York, NY",
        },
      ],
      unrecognized: [],
      cities: [],
    });
  });

  it("marks a value that would be blanked", () => {
    expect(plan("United States").changes).toEqual([
      { id: "0", from: "United States", to: null },
    ]);
  });

  it("reports what it cannot parse and does not change it", () => {
    expect(plan("London, England", "Georgia")).toEqual({
      changes: [],
      unrecognized: [
        { id: "0", location: "London, England" },
        { id: "1", location: "Georgia" },
      ],
      cities: [],
    });
  });

  it("sets a lone city aside for completion", () => {
    expect(plan("Boston").cities).toEqual([{ id: "0", location: "Boston" }]);
  });

  it("skips blank rows and rows already in format", () => {
    expect(plan(null, "", "   ", "Boston, MA", "California", "Canada")).toEqual({
      changes: [],
      unrecognized: [],
      cities: [],
    });
  });
});
