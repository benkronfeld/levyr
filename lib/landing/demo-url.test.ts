import { describe, expect, it } from "vitest";

import { toDemoUrl } from "./demo-url";

describe("toDemoUrl", () => {
  it("points at the configured origin", () => {
    expect(toDemoUrl("https://demo.example.com")).toBe("https://demo.example.com");
    expect(toDemoUrl(" http://localhost:3001/ ")).toBe("http://localhost:3001");
    expect(toDemoUrl("https://demo.example.com/demo?x=1")).toBe(
      "https://demo.example.com",
    );
  });

  it("returns null for missing, non-http or malformed values", () => {
    for (const raw of [undefined, "", "  ", "demo.example.com", "javascript:alert(1)", "ftp://x.com", "https://"]) {
      expect(toDemoUrl(raw)).toBeNull();
    }
  });
});
