import { describe, expect, it } from "vitest";

import {
  COMPANY_CSV_FIELDS,
  CsvParseError,
  LEAD_CSV_FIELDS,
  csvFields,
  parseCsv,
  suggestCsvMapping,
} from "./csv";

describe("parseCsv", () => {
  it("parses a simple CSV", () => {
    expect(
      parseCsv(
        "full_name,email\nAlice,alice@example.com\nBob,bob@example.com",
      ),
    ).toEqual({
      headers: ["full_name", "email"],
      rows: [
        ["Alice", "alice@example.com"],
        ["Bob", "bob@example.com"],
      ],
    });
  });

  it("keeps empty cells", () => {
    expect(parseCsv("a,b,c\n1,,3")).toEqual({
      headers: ["a", "b", "c"],
      rows: [["1", "", "3"]],
    });
  });

  it("parses a quoted field containing commas", () => {
    expect(parseCsv('name,note\nAlice,"Hello, world"')).toEqual({
      headers: ["name", "note"],
      rows: [["Alice", "Hello, world"]],
    });
  });

  it("unescapes doubled quotes", () => {
    expect(parseCsv('name,quote\nAlice,"She said ""hi"""')).toEqual({
      headers: ["name", "quote"],
      rows: [["Alice", 'She said "hi"']],
    });
  });

  it("parses a quoted field containing newlines", () => {
    expect(parseCsv('name,note\nAlice,"line one\nline two"')).toEqual({
      headers: ["name", "note"],
      rows: [["Alice", "line one\nline two"]],
    });
  });

  it("handles CRLF line endings", () => {
    expect(parseCsv("a,b\r\n1,2\r\n3,4\r\n")).toEqual({
      headers: ["a", "b"],
      rows: [
        ["1", "2"],
        ["3", "4"],
      ],
    });
  });

  it("handles bare CR line endings", () => {
    expect(parseCsv("a,b\r1,2")).toEqual({
      headers: ["a", "b"],
      rows: [["1", "2"]],
    });
  });

  it("strips a UTF-8 BOM", () => {
    expect(parseCsv("﻿name,email\nAlice,a@example.com")).toEqual({
      headers: ["name", "email"],
      rows: [["Alice", "a@example.com"]],
    });
  });

  it("ignores a completely empty trailing line", () => {
    expect(parseCsv("a,b\n1,2\n")).toEqual({
      headers: ["a", "b"],
      rows: [["1", "2"]],
    });
    expect(parseCsv("a,b\n1,2\n\n")).toEqual({
      headers: ["a", "b"],
      rows: [["1", "2"]],
    });
  });

  it("returns no rows for a header-only file", () => {
    expect(parseCsv("a,b")).toEqual({ headers: ["a", "b"], rows: [] });
  });

  it("throws a typed error for an unterminated quote", () => {
    expect(() => parseCsv('a,b\n"oops')).toThrow(CsvParseError);
    expect(() => parseCsv('a,b\n"oops')).toThrow("closing quote");
  });
});

describe("suggestCsvMapping", () => {
  it("matches aliases regardless of case and punctuation", () => {
    expect(
      suggestCsvMapping(
        ["Full Name", "e-mail", "LinkedIn_URL", "Company", "Job Title"],
        "leads",
      ),
    ).toEqual({
      full_name: 0,
      email: 1,
      linkedin_url: 2,
      company: 3,
      job_title: 4,
      location: null,
      phone: null,
    });
  });

  it("matches snake_case headers", () => {
    expect(
      suggestCsvMapping(
        ["full_name", "email", "linkedin_url", "company", "job_title"],
        "leads",
      ),
    ).toEqual({
      full_name: 0,
      email: 1,
      linkedin_url: 2,
      company: 3,
      job_title: 4,
      location: null,
      phone: null,
    });
  });

  it("maps a person's location column", () => {
    expect(
      suggestCsvMapping(["Full Name", "City, State"], "leads"),
    ).toEqual({
      full_name: 0,
      email: null,
      linkedin_url: null,
      company: null,
      job_title: null,
      location: 1,
      phone: null,
    });
  });

  it("maps a company's columns", () => {
    expect(
      suggestCsvMapping(
        ["Company Name", "Web Site", "City", "Employees", "Custom Tags"],
        "companies",
      ),
    ).toEqual({
      name: 0,
      website: 1,
      location: 2,
      industry: null,
      linkedin_url: null,
      size: 3,
      tags: 4,
    });
  });

  it("leaves unmatched fields null", () => {
    expect(suggestCsvMapping(["Name", "Notes"], "leads")).toEqual({
      full_name: 0,
      email: null,
      linkedin_url: null,
      company: null,
      job_title: null,
      location: null,
      phone: null,
    });
  });

  it("never maps one header index to two fields", () => {
    const mapping = suggestCsvMapping(["Company", "Company"], "companies");
    expect(mapping.name).toBe(0);

    const used = Object.values(mapping).filter(
      (value): value is number => value !== null,
    );
    expect(new Set(used).size).toBe(used.length);
  });

  it("lets the first matching field win for a header", () => {
    // "Company Name" fits the lead's company field; "Company" then has no home.
    const mapping = suggestCsvMapping(
      ["Name", "Company Name", "Company"],
      "leads",
    );
    expect(mapping.full_name).toBe(0);
    expect(mapping.company).toBe(1);
  });
});

describe("field descriptors", () => {
  it("marks the required fields", () => {
    expect(LEAD_CSV_FIELDS.find((field) => field.key === "full_name")?.required).toBe(
      true,
    );
    expect(LEAD_CSV_FIELDS.find((field) => field.key === "email")?.required).toBe(
      false,
    );
    expect(
      COMPANY_CSV_FIELDS.find((field) => field.key === "name")?.required,
    ).toBe(true);
    expect(
      COMPANY_CSV_FIELDS.find((field) => field.key === "website")?.required,
    ).toBe(false);
  });

  it("returns the fields for a kind", () => {
    expect(csvFields("leads")).toBe(LEAD_CSV_FIELDS);
    expect(csvFields("companies")).toBe(COMPANY_CSV_FIELDS);
  });
});
