import { describe, expect, it } from "vitest";

import { loginSchema } from "./schema";

describe("loginSchema", () => {
  it("accepts an email and password", () => {
    const parsed = loginSchema.safeParse({
      email: "owner@example.com",
      password: "correct horse battery staple",
    });

    expect(parsed.success).toBe(true);
  });

  it("trims and lowercases the email before validating", () => {
    const parsed = loginSchema.safeParse({
      email: "  Owner@Example.com  ",
      password: "secret",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.email).toBe("owner@example.com");
  });

  it("does not trim the password", () => {
    const parsed = loginSchema.safeParse({
      email: "owner@example.com",
      password: "  spaced  ",
    });

    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.password).toBe("  spaced  ");
  });

  it("rejects an invalid email", () => {
    expect(
      loginSchema.safeParse({ email: "not-an-email", password: "secret" }).success,
    ).toBe(false);
  });

  it("rejects an empty password", () => {
    expect(
      loginSchema.safeParse({ email: "owner@example.com", password: "" }).success,
    ).toBe(false);
  });

  it("rejects missing fields", () => {
    expect(loginSchema.safeParse({}).success).toBe(false);
    expect(loginSchema.safeParse({ email: "owner@example.com" }).success).toBe(false);
    expect(loginSchema.safeParse({ password: "secret" }).success).toBe(false);
  });

  it("bounds the email length", () => {
    expect(
      loginSchema.safeParse({
        email: `${"a".repeat(400)}@example.com`,
        password: "secret",
      }).success,
    ).toBe(false);
  });

  it("bounds the password length", () => {
    expect(
      loginSchema.safeParse({
        email: "owner@example.com",
        password: "a".repeat(1025),
      }).success,
    ).toBe(false);
    expect(
      loginSchema.safeParse({
        email: "owner@example.com",
        password: "a".repeat(1024),
      }).success,
    ).toBe(true);
  });
});
