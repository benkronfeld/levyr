import { describe, expect, it } from "vitest";

import {
  DEFAULT_PAGE_SIZE,
  pageRange,
  paginationSchema,
  SEQUENCE_PAGE_SIZE,
  totalPages,
} from "./pagination";

describe("paginationSchema", () => {
  it("defaults to page 1 and page_size 25", () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, page_size: 25 });
    expect(paginationSchema.parse({ page: undefined, page_size: undefined })).toEqual(
      { page: 1, page_size: 25 },
    );
  });

  it("coerces numeric query strings", () => {
    expect(paginationSchema.parse({ page: "3", page_size: "25" })).toEqual({
      page: 3,
      page_size: 25,
    });
  });

  it("accepts the boundaries", () => {
    expect(paginationSchema.parse({ page: 1, page_size: 1 })).toEqual({
      page: 1,
      page_size: 1,
    });
    expect(paginationSchema.parse({ page: 100000, page_size: 100 })).toEqual({
      page: 100000,
      page_size: 100,
    });
  });

  it("rejects out-of-range pages", () => {
    expect(paginationSchema.safeParse({ page: 0 }).success).toBe(false);
    expect(paginationSchema.safeParse({ page: -1 }).success).toBe(false);
    expect(paginationSchema.safeParse({ page: 100001 }).success).toBe(false);
    expect(paginationSchema.safeParse({ page: 1.5 }).success).toBe(false);
    expect(paginationSchema.safeParse({ page: "nope" }).success).toBe(false);
  });

  it("rejects out-of-range page sizes", () => {
    expect(paginationSchema.safeParse({ page_size: 0 }).success).toBe(false);
    expect(paginationSchema.safeParse({ page_size: 101 }).success).toBe(false);
    expect(paginationSchema.safeParse({ page_size: 2.5 }).success).toBe(false);
  });
});

describe("fixed page sizes", () => {
  it("shows 25 rows per table and 10 signals", () => {
    expect(DEFAULT_PAGE_SIZE).toBe(25);
    expect(SEQUENCE_PAGE_SIZE).toBe(10);
  });
});

describe("pageRange", () => {
  it("returns inclusive zero-based ranges", () => {
    expect(pageRange(1, 50)).toEqual({ from: 0, to: 49 });
    expect(pageRange(2, 50)).toEqual({ from: 50, to: 99 });
    expect(pageRange(3, 25)).toEqual({ from: 50, to: 74 });
    expect(pageRange(1, 1)).toEqual({ from: 0, to: 0 });
  });
});

describe("totalPages", () => {
  it("returns zero for an empty result set", () => {
    expect(totalPages(0, 50)).toBe(0);
    expect(totalPages(-3, 50)).toBe(0);
  });

  it("rounds up partial pages", () => {
    expect(totalPages(1, 50)).toBe(1);
    expect(totalPages(50, 50)).toBe(1);
    expect(totalPages(51, 50)).toBe(2);
    expect(totalPages(100, 25)).toBe(4);
    expect(totalPages(101, 25)).toBe(5);
  });
});
