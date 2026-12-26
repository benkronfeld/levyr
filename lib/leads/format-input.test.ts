import { describe, expect, it } from "vitest";

import { formatPhoneInput, sanitizeInput } from "@/lib/leads/format-input";
import { leadCreateSchema, leadUpdateSchema } from "@/lib/leads/schema";

const base = {
  full_name: "Jane Doe",
  list_ids: ["22222222-2222-4222-8222-222222222222"],
};

describe("locked input formatting", () => {
  it("shapes a phone number as it is typed", () => {
    expect(formatPhoneInput("555")).toBe("(555");
    expect(formatPhoneInput("5551")).toBe("(555) 1");
    expect(formatPhoneInput("+1 555.123.4567 99")).toBe("(555) 123-4567");
    expect(formatPhoneInput("abc")).toBe("");
  });

  it("rejects a foreign number instead of reshaping it", () => {
    for (const typed of ["+44 20 7946 0958", "+65 9123 4567", "(+65) 9123 4567"]) {
      expect(formatPhoneInput(typed)).toBe(typed);
      expect(leadUpdateSchema.safeParse({ phone: typed }).success).toBe(false);
    }
    for (const us of ["+1 (555) 123-4567", "+ 1 555-123-4567", "+(1) 5551234567"]) {
      expect(formatPhoneInput(us)).toBe("(555) 123-4567");
      expect(leadUpdateSchema.parse({ phone: us }).phone).toBe("(555) 123-4567");
    }
  });

  it("refuses leading spaces, and any space in an email or link", () => {
    expect(sanitizeInput("full_name", "  Jane Doe")).toBe("Jane Doe");
    expect(sanitizeInput("email", " a @b.com ")).toBe("a@b.com");
  });
});

describe("contact validation", () => {
  it("keeps a typed phone number, in one format", () => {
    expect(
      leadCreateSchema.parse({ ...base, phone: "555-123-4567" }).phone,
    ).toBe("(555) 123-4567");
    expect(leadCreateSchema.safeParse({ ...base, phone: "12345" }).success).toBe(
      false,
    );
    expect(leadUpdateSchema.parse({}).phone).toBeUndefined();
  });

  it("requires a full email and a LinkedIn profile link", () => {
    for (const bad of [{ email: "a@gmail" }, { linkedin_url: "google.com" }]) {
      expect(leadCreateSchema.safeParse({ ...base, ...bad }).success).toBe(false);
    }
    expect(
      leadCreateSchema.parse({ ...base, linkedin_url: "linkedin.com/in/jane" })
        .linkedin_url,
    ).toBe("https://linkedin.com/in/jane");
  });
});
