import { describe, expect, it } from "vitest";

import { DEFAULT_NEXT_PATH, safeNextPath } from "./redirect";

describe("safeNextPath", () => {
  it("accepts same-origin relative paths", () => {
    expect(safeNextPath("/leads")).toBe("/leads");
    expect(safeNextPath("/leads/companies")).toBe("/leads/companies");
    expect(safeNextPath("/sequences?tab=all")).toBe("/sequences?tab=all");
    expect(safeNextPath("/settings#defaults")).toBe("/settings#defaults");
    expect(safeNextPath("/")).toBe(DEFAULT_NEXT_PATH);
  });

  it("rejects login, API, and internal asset destinations", () => {
    expect(safeNextPath("/login")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/login?next=/leads")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/login/anything")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/api")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/api/mailboxes")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/_next/static/chunk.js")).toBe(DEFAULT_NEXT_PATH);
  });

  it("rejects encoded path separators", () => {
    expect(safeNextPath("/%2f%2fevil.example.com")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/%5c%5cevil.example.com")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/leads%2f..%2fsettings")).toBe(DEFAULT_NEXT_PATH);
  });

  it("trims surrounding whitespace", () => {
    expect(safeNextPath("  /finder  ")).toBe("/finder");
  });

  it("falls back for missing or non-string values", () => {
    expect(safeNextPath(undefined)).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath(null)).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath(42)).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath({ next: "/leads" })).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("   ")).toBe(DEFAULT_NEXT_PATH);
  });

  it("rejects protocol-relative paths", () => {
    expect(safeNextPath("//evil.example.com")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("///evil.example.com")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("//evil.example.com/leads")).toBe(DEFAULT_NEXT_PATH);
  });

  it("rejects absolute URLs and pseudo-schemes", () => {
    expect(safeNextPath("https://evil.example.com")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("http://evil.example.com")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("javascript:alert(1)")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("data:text/html,boom")).toBe(DEFAULT_NEXT_PATH);
  });

  it("rejects paths without a leading slash", () => {
    expect(safeNextPath("leads")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("../leads")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("?next=/leads")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("#/leads")).toBe(DEFAULT_NEXT_PATH);
  });

  it("rejects backslashes", () => {
    expect(safeNextPath("\\\\evil.example.com")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/\\evil.example.com")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/leads\\..\\settings")).toBe(DEFAULT_NEXT_PATH);
  });

  it("rejects control characters", () => {
    expect(safeNextPath("/leads\r\nSet-Cookie: x=1")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/leads\n")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/leads\t")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/leads\u0000")).toBe(DEFAULT_NEXT_PATH);
    expect(safeNextPath("/leads\u007f")).toBe(DEFAULT_NEXT_PATH);
  });

  it("rejects overlong values", () => {
    expect(safeNextPath(`/${"a".repeat(2048)}`)).toBe(DEFAULT_NEXT_PATH);
  });
});
