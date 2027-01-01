import { describe, expect, it } from "vitest";

import {
  COMPANY_SIZE_BUCKETS,
  displayCompanySize,
  normalizeCompanySize,
} from "./size-bands";

describe("normalizeCompanySize", () => {
  it.each(COMPANY_SIZE_BUCKETS)("keeps %s", (bucket) => {
    expect(normalizeCompanySize(bucket)).toBe(bucket);
  });

  it.each([
    ["9 people", "1-10"],
    ["67", "51-200"],
    ["10", "1-10"],
    ["11", "11-50"],
    ["1,200 employees", "1001-5000"],
    ["~300", "201-500"],
    ["10000", "5001-10,000"],
    ["10001", "10,001+"],
    ["10k+", "10,001+"],
    ["1.5k", "1001-5000"],
    ["5-10k", "5001-10,000"],
    ["200+", "201-500"],
    ["over 500", "501-1000"],
    ["under 11", "1-10"],
    ["51–200", "51-200"],
    ["51 to 200", "51-200"],
    ["2-10", "1-10"],
    ["10-50", "11-50"],
    ["50-200", "51-200"],
    ["5,001-10,000", "5001-10,000"],
    ["1,001-5,000 employees", "1001-5000"],
    ["founded 2015, 40 people", "11-50"],
    ["40 members", "11-50"],
  ])("reads %s as %s", (value, bucket) => {
    expect(normalizeCompanySize(value)).toBe(bucket);
  });

  it.each([null, undefined, "", "small", "0"])("reads no size in %s", (value) => {
    expect(normalizeCompanySize(value)).toBeNull();
  });
});

describe("displayCompanySize", () => {
  it("buckets a stored number and keeps other text", () => {
    expect(displayCompanySize("67")).toBe("51-200");
    expect(displayCompanySize("small")).toBe("small");
    expect(displayCompanySize(null)).toBeNull();
  });
});
