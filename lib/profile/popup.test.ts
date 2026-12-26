import { describe, expect, it } from "vitest";

import type { LeadRow } from "@/lib/leads/types";

import { companiesOfLeads, companyPopupKey, historyStamp } from "./popup";

describe("companyPopupKey", () => {
  it("uses the id, or the normalized name for a stand-in", () => {
    expect(companyPopupKey({ id: "c1", name: "Acme" })).toBe("c1");
    expect(companyPopupKey({ id: "", name: "Acme, Inc." })).toBe("name:acme");
  });
});

describe("companiesOfLeads", () => {
  it("lists each named company once and skips people without one", () => {
    const lead = (company: string | null) =>
      ({ company, email: null }) as LeadRow;
    const found = companiesOfLeads(
      [lead("Acme"), lead("Acme, Inc."), lead(null)],
      [],
    );
    expect(found.map(companyPopupKey)).toEqual(["name:acme"]);
  });
});

describe("historyStamp", () => {
  it("changes when a reply arrives", () => {
    expect(historyStamp([], ["b", "a"])).toBe("a,b");
    expect(historyStamp([], [])).not.toBe(historyStamp([], ["a"]));
  });
});
