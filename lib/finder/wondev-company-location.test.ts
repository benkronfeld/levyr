import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parseCompanyData } from "./wondev-company";

const locationOf = (location: string) =>
  parseCompanyData(
    { data: { company: { domain: "acme.com", location } } },
    { domain: "acme.com" },
  )?.location;

describe("a finder record's location", () => {
  it("has no street or postcode", () => {
    expect(locationOf("620 8th Avenue, 10018, New York, NY, US")).toBe(
      "New York, NY, US",
    );
    expect(locationOf("1 Main St, Suite 4, Boston, Massachusetts 02110")).toBe(
      "Boston, Massachusetts",
    );
    expect(locationOf("Austin, Texas, United States")).toBe(
      "Austin, Texas, United States",
    );
  });
});
