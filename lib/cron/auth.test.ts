import { describe, expect, it } from "vitest";

import { bearerToken, isCronAuthorized } from "./auth";

const SECRET = "test-cron-secret";

describe("bearerToken", () => {
  it("extracts a bearer token case-insensitively", () => {
    expect(bearerToken(`Bearer ${SECRET}`)).toBe(SECRET);
    expect(bearerToken(`bearer ${SECRET}`)).toBe(SECRET);
    expect(bearerToken(`  BEARER   ${SECRET}  `)).toBe(SECRET);
  });

  it("rejects missing, empty, and non-bearer headers", () => {
    expect(bearerToken(null)).toBeNull();
    expect(bearerToken(undefined)).toBeNull();
    expect(bearerToken("")).toBeNull();
    expect(bearerToken("Bearer")).toBeNull();
    expect(bearerToken("Bearer   ")).toBeNull();
    expect(bearerToken(`Basic ${SECRET}`)).toBeNull();
  });
});

describe("isCronAuthorized", () => {
  it("accepts only the exact secret", () => {
    expect(isCronAuthorized(`Bearer ${SECRET}`, SECRET)).toBe(true);
    expect(isCronAuthorized(`Bearer ${SECRET}x`, SECRET)).toBe(false);
    expect(isCronAuthorized(`Bearer ${SECRET.slice(0, -1)}`, SECRET)).toBe(false);
    expect(isCronAuthorized("Bearer ", SECRET)).toBe(false);
    expect(isCronAuthorized(null, SECRET)).toBe(false);
  });

  it("hashes unequal lengths safely", () => {
    expect(isCronAuthorized("Bearer short", "a-much-longer-secret-value")).toBe(false);
  });
});
