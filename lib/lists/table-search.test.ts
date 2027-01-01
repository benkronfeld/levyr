import { describe, expect, it } from "vitest";

import {
  previewRows,
  searchCompanies,
  searchLeads,
  type SearchableCompany,
  type SearchableLead,
} from "./table-search";

const company = (fields: Partial<SearchableCompany>): SearchableCompany => ({
  name: "Acme",
  website: null,
  location: null,
  industry: null,
  size: null,
  priority: null,
  tags: [],
  ...fields,
});

const lead = (fields: Partial<SearchableLead>): SearchableLead => ({
  full_name: "Jane Doe",
  email: null,
  phone: null,
  company: null,
  job_title: null,
  location: null,
  priority: null,
  sending_status: "not_enrolled",
  ...fields,
});

describe("searchCompanies", () => {
  const named = company({ name: "Atlanta" });
  const placed = company({ name: "Beta", location: "Atlanta, GA" });

  it("shows every match while a word is being typed", () => {
    expect(searchCompanies([named, placed], "atlan")).toEqual([named, placed]);
  });

  it("reads a whole place as the location", () => {
    expect(searchCompanies([named, placed], "Atlanta")).toEqual([placed]);
  });

  it("reads a tag's name as the tag", () => {
    const tagged = company({ tags: [{ name: "Industry" }] });
    const called = company({ name: "Industry" });
    expect(searchCompanies([called, tagged], "industry")).toEqual([tagged]);
  });

  it("finds website, size and priority", () => {
    const row = company({
      website: "https://beta.io",
      size: "11-50",
      priority: "high",
    });
    for (const term of ["beta.io", "11-50", "high"]) {
      expect(searchCompanies([company({}), row], term)).toEqual([row]);
    }
  });
});

describe("searchLeads", () => {
  it("finds a phone number by its digits", () => {
    const row = lead({ phone: "(610) 555-0142" });
    expect(searchLeads([lead({}), row], "6105550142")).toEqual([row]);
  });

  it("finds sending status and priority", () => {
    const replied = lead({ sending_status: "replied" });
    const low = lead({ priority: "low" });
    expect(searchLeads([replied, low], "replied")).toEqual([replied]);
    expect(searchLeads([replied, low], "low")).toEqual([low]);
    expect(searchLeads([replied, low], "not enr")).toEqual([low]);
  });
});

describe("previewRows", () => {
  const rows = [lead({ full_name: "Ann" }), lead({ full_name: "Bob" })];

  it("narrows to what has been typed, but never to nothing", () => {
    expect(previewRows(rows, "", "bo", searchLeads)).toEqual([rows[1]]);
    expect(previewRows(rows, "", "zed", searchLeads)).toEqual(rows);
  });
});
