import { describe, expect, it } from "vitest";

import {
  documentExtension,
  documentRecordSchema,
  documentUploadSchema,
  profileUpdateSchema,
} from "./schema";

describe("profile schemas", () => {
  it("normalizes links and blanks", () => {
    expect(
      profileUpdateSchema.parse({
        full_name: "  ",
        linkedin_url: "linkedin.com/in/alex",
        instagram_url: "",
      }),
    ).toEqual({
      full_name: null,
      linkedin_url: "https://linkedin.com/in/alex",
      instagram_url: null,
    });
  });

  it("leaves unsent fields out", () => {
    expect(profileUpdateSchema.parse({ full_name: "Alex" })).toEqual({
      full_name: "Alex",
    });
  });

  it("leaves the photo to its own routes", () => {
    expect(profileUpdateSchema.parse({ photo: null })).toEqual({});
  });

  it("takes only PDF and Word files", () => {
    expect(documentExtension("Resume.PDF")).toBe("pdf");
    expect(documentExtension("constructor")).toBeNull();
    expect(
      documentUploadSchema.safeParse({ file_name: "a.exe", size: 10 }).success,
    ).toBe(false);
  });

  it("refuses a storage path it did not issue", () => {
    const record = { file_name: "a.pdf", path: "../a.pdf" };
    expect(documentRecordSchema.safeParse(record).success).toBe(false);
  });
});
