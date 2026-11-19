import { describe, expect, it } from "vitest";

import {
  attachmentPublicUrl,
  buildStoragePath,
  EMAIL_ATTACHMENTS_BUCKET,
  isImageUpload,
  MAX_UPLOAD_BYTES,
  sanitizeUploadFileName,
  uploadRequestSchema,
  UPLOAD_ACCEPT,
} from "./schema";

const VALID = {
  file_name: "diagram.png",
  content_type: "image/png",
  size: 1024,
} as const;

describe("uploadRequestSchema", () => {
  it("accepts an allowed image", () => {
    const parsed = uploadRequestSchema.safeParse(VALID);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.content_type).toBe("image/png");
      expect(parsed.data.size).toBe(1024);
    }
  });

  it("accepts a PDF and keeps the display name", () => {
    const parsed = uploadRequestSchema.safeParse({
      file_name: "Rate sheet.pdf",
      content_type: "application/pdf",
      size: MAX_UPLOAD_BYTES,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.file_name).toBe("Rate sheet.pdf");
  });

  it("rejects a file over the size limit", () => {
    const parsed = uploadRequestSchema.safeParse({
      ...VALID,
      size: MAX_UPLOAD_BYTES + 1,
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.flatten().fieldErrors.size?.[0]).toContain("10 MB");
    }
  });

  it("rejects an empty or fractional size", () => {
    expect(uploadRequestSchema.safeParse({ ...VALID, size: 0 }).success).toBe(
      false,
    );
    expect(uploadRequestSchema.safeParse({ ...VALID, size: 1.5 }).success).toBe(
      false,
    );
  });

  it("rejects a disallowed MIME type", () => {
    const parsed = uploadRequestSchema.safeParse({
      ...VALID,
      content_type: "text/html",
    });
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.flatten().fieldErrors.content_type?.[0]).toBe(
        "Choose a PNG, JPEG, GIF, WebP, or PDF file.",
      );
    }
  });

  it("rejects a blank or oversized file name", () => {
    expect(uploadRequestSchema.safeParse({ ...VALID, file_name: "   " }).success).toBe(
      false,
    );
    expect(
      uploadRequestSchema.safeParse({ ...VALID, file_name: "a".repeat(201) })
        .success,
    ).toBe(false);
  });

  it("strips a path from the submitted file name", () => {
    const parsed = uploadRequestSchema.safeParse({
      ...VALID,
      file_name: "C:\\Users\\ben\\pictures\\shot.png",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.file_name).toBe("shot.png");
  });
});

describe("sanitizeUploadFileName", () => {
  it("falls back to attachment when nothing usable remains", () => {
    expect(sanitizeUploadFileName("  ..  ")).toBe("attachment");
    expect(sanitizeUploadFileName("\u0000<>")).toBe("attachment");
  });

  it("removes control characters and markup brackets", () => {
    expect(sanitizeUploadFileName("bad\u0000<name>.png")).toBe("badname.png");
  });

  it("collapses whitespace and caps the length", () => {
    expect(sanitizeUploadFileName("a   b\tc.png")).toBe("a b c.png");
    expect(sanitizeUploadFileName("x".repeat(300))).toHaveLength(120);
  });
});

describe("buildStoragePath", () => {
  it("uses the MIME extension and a sanitized id", () => {
    expect(buildStoragePath("image/jpeg", "AbC-123")).toBe(
      "uploads/AbC-123.jpg",
    );
    expect(buildStoragePath("application/pdf", "0f8fad5b-d9cb")).toBe(
      "uploads/0f8fad5b-d9cb.pdf",
    );
  });

  it("rejects an id with no safe characters", () => {
    expect(() => buildStoragePath("image/png", "../..")).toThrow();
  });
});

describe("attachmentPublicUrl", () => {
  it("builds a public Storage URL with encoded segments", () => {
    expect(
      attachmentPublicUrl("https://abc.supabase.co/", "uploads/a b.png"),
    ).toBe(
      `https://abc.supabase.co/storage/v1/object/public/${EMAIL_ATTACHMENTS_BUCKET}/uploads/a%20b.png`,
    );
  });
});

describe("upload helpers", () => {
  it("marks only image types as images", () => {
    expect(isImageUpload("image/png")).toBe(true);
    expect(isImageUpload("image/webp")).toBe(true);
    expect(isImageUpload("application/pdf")).toBe(false);
  });

  it("lists every allowed type in the accept attribute", () => {
    expect(UPLOAD_ACCEPT).toBe(
      "image/png,image/jpeg,image/gif,image/webp,application/pdf",
    );
  });
});
