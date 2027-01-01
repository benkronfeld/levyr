import { describe, expect, it } from "vitest";

import { formatLocation } from "@/lib/location/format";

import { seedDemoState } from ".";

describe("demo fixture locations", () => {
  it("are already in the one location format", () => {
    const { leads, companies } = seedDemoState(new Date("2026-12-30T12:00:00Z"));
    const locations = [...leads, ...companies]
      .map((row) => row.location)
      .filter((location) => location !== null);

    expect(locations.length).toBeGreaterThan(0);
    for (const location of locations) {
      expect(formatLocation(location)).toBe(location);
    }
  });
});
