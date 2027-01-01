import { describe, expect, it } from "vitest";

import { describeLocation, formatLocation } from "@/lib/location/format";

/** [input, output] the formatter understands. */
const RECOGNIZED: Array<[string, string]> = [
  // Spec M23 checklist.
  ["New York, New York, United States", "New York, NY"],
  ["Boston, Massachusetts", "Boston, MA"],
  ["California", "California"],
  ["Toronto, Ontario, Canada", "Toronto, Canada"],
  ["London, England, United Kingdom", "London, United Kingdom"],
  ["Canada", "Canada"],
  // US.
  ["Boston, MA", "Boston, MA"],
  ["boston, ma", "boston, MA"],
  ["New York, NY, USA", "New York, NY"],
  ["Washington, District of Columbia", "Washington, DC"],
  ["Washington, D.C.", "Washington, DC"],
  ["Washington DC", "Washington, DC"],
  ["San Juan, Puerto Rico", "San Juan, PR"],
  ["Cambridge, Middlesex County, Massachusetts, U.S.A.", "Cambridge, MA"],
  ["Boston, MA 02110", "Boston, MA"],
  ["Boston, Massachusetts 02110-1234, US", "Boston, MA"],
  ["Boston, MA, 02110", "Boston, MA"],
  ["100 Main St, Boston, MA 02110", "Boston, MA"],
  ["California, United States", "California"],
  ["CA, United States of America", "California"],
  ["Georgia, United States", "Georgia"],
  ["Austin, United States", "Austin"],
  ["Greater Boston Area, United States", "Greater Boston Area"],
  ["Atlanta, Georgia", "Atlanta, GA"],
  ["Toronto, CA", "Toronto, CA"],
  // Outside the US.
  ["London, UK", "London, United Kingdom"],
  ["Dubai, U.A.E.", "Dubai, United Arab Emirates"],
  ["Singapore, Singapore", "Singapore"],
  ["Ontario, Canada", "Canada"],
  ["England, United Kingdom", "United Kingdom"],
  ["Victoria, Australia", "Australia"],
  ["Victoria, British Columbia, Canada", "Victoria, Canada"],
  ["Quebec, Canada", "Quebec, Canada"],
  ["Tbilisi, Georgia", "Tbilisi, Georgia"],
  ["Batumi, Adjara, Georgia", "Batumi, Georgia"],
  ["UK", "United Kingdom"],
  // Cleanup.
  ['  "Boston ,  Massachusetts"  ', "Boston, MA"],
  ["Paris,, France,", "Paris, France"],
];

/** Input returned as written, after trimming. */
const UNRECOGNIZED: Array<[string, string]> = [
  ["CA", "CA"],
  ["DC", "DC"],
  ["Georgia", "Georgia"],
  ["Remote", "Remote"],
  ["Toronto, Ontario", "Toronto, Ontario"],
  ["London, England", "London, England"],
  ["Toronto, ON", "Toronto, ON"],
  ["Toronto, Ontario, CA", "Toronto, Ontario, CA"],
];

describe("describeLocation", () => {
  it.each(RECOGNIZED)("formats %j as %j", (input, output) => {
    expect(describeLocation(input)).toEqual({
      value: output,
      recognized: true,
    });
  });

  it.each(UNRECOGNIZED)("keeps %j as written", (input, output) => {
    expect(describeLocation(input)).toEqual({
      value: output,
      recognized: false,
    });
  });

  it.each([null, undefined, "", "   ", " , , ", '""', "United States", "USA"])(
    "makes %j blank",
    (input) => {
      expect(describeLocation(input)).toEqual({
        value: null,
        recognized: true,
      });
    },
  );
});

describe("formatLocation", () => {
  it("returns the described value", () => {
    expect(formatLocation("Boston, Massachusetts")).toBe("Boston, MA");
    expect(formatLocation(null)).toBeNull();
  });

  it("changes nothing the second time", () => {
    const parts = [
      "", "Boston", "CA", "Georgia", "Tbilisi", "Ontario", "Quebec",
      "England", "New York", "District of Columbia", "Singapore", "Canada",
      "UK", "United States", "02110", "1 Main St", "Puerto Rico", '"x"', "'",
    ];
    const inputs = [...RECOGNIZED, ...UNRECOGNIZED].map(([input]) => input);
    for (const a of parts) {
      for (const b of parts) {
        for (const c of parts) inputs.push(`${a}, ${b}, ${c}`);
      }
    }

    for (const input of inputs) {
      const once = formatLocation(input);
      expect(formatLocation(once), input).toBe(once);
      // Input that cannot be parsed is left alone, whatever it says.
      if (describeLocation(input).recognized) {
        expect(once ?? "", input).not.toContain("United States");
      }
    }
  });
});

describe("metro and area formats", () => {
  it.each([
    "New York City Metropolitan Area",
    "Los Angeles Metropolitan Area",
    "Greater Boston Area",
    "San Francisco Bay Area",
  ])("accepts %s as written", (value) => {
    expect(describeLocation(value)).toEqual({ value, recognized: true });
  });
});
