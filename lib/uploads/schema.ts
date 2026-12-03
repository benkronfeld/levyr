/**
 * Email-attachment upload schema shared by the composer and POST /api/uploads.
 * Client-safe: no server-only imports.
 */

import { z } from "zod";

/** Public Storage bucket created by 20261118150000_email_attachments_bucket.sql. */
export const EMAIL_ATTACHMENTS_BUCKET = "email-attachments";

/** Signed uploads go straight to Storage, so the Vercel body cap does not apply. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const MAX_UPLOAD_FILE_NAME = 200;

export const UPLOAD_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "application/pdf",
] as const;

export type UploadMimeType = (typeof UPLOAD_MIME_TYPES)[number];

/** Value for an `<input type="file">` accept attribute. */
export const UPLOAD_ACCEPT = UPLOAD_MIME_TYPES.join(",");

/** Images only, for places a PDF link makes no sense (e.g. a signature). */
export const IMAGE_ACCEPT = UPLOAD_MIME_TYPES.filter((type) =>
  type.startsWith("image/"),
).join(",");

const EXTENSIONS: Record<UploadMimeType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "application/pdf": "pdf",
};

export function isUploadMimeType(value: string): value is UploadMimeType {
  return (UPLOAD_MIME_TYPES as readonly string[]).includes(value);
}

/** True when the upload is displayed inline rather than linked. */
export function isImageUpload(contentType: UploadMimeType): boolean {
  return contentType.startsWith("image/");
}

/**
 * Derives a display name for a link label: drops any client-side path, control
 * characters, and markup-breaking angle brackets, collapses whitespace, and
 * caps the length. Falls back to "attachment" when nothing usable remains.
 */
export function sanitizeUploadFileName(input: string): string {
  const withoutPath = input.split(/[\\/]/).pop() ?? "";
  const cleaned = withoutPath
    .replace(/\s+/g, " ")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>"]/g, "")
    .replace(/^[.\s]+/, "")
    .trim()
    .slice(0, 120)
    .trim();

  return cleaned === "" ? "attachment" : cleaned;
}

/** Object path inside the bucket; the extension follows the MIME type, not the name. */
export function buildStoragePath(
  contentType: UploadMimeType,
  id: string,
): string {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "");
  if (safeId === "") throw new Error("Upload id must contain a safe character.");

  return `uploads/${safeId}.${EXTENSIONS[contentType]}`;
}

/** Public object URL that resolves in an email client without a session. */
export function attachmentPublicUrl(baseUrl: string, path: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  const encoded = path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  return `${base}/storage/v1/object/public/${EMAIL_ATTACHMENTS_BUCKET}/${encoded}`;
}

/** POST /api/uploads request: metadata only; the bytes never pass through Vercel. */
export const uploadRequestSchema = z.object({
  file_name: z
    .string()
    .trim()
    .min(1, "Choose a file.")
    .max(MAX_UPLOAD_FILE_NAME, "File name is too long.")
    .transform(sanitizeUploadFileName),
  content_type: z.enum(UPLOAD_MIME_TYPES, {
    error: "Choose a PNG, JPEG, GIF, WebP, or PDF file.",
  }),
  size: z
    .number()
    .int("File size must be a whole number of bytes.")
    .positive("The file is empty.")
    .max(MAX_UPLOAD_BYTES, "The file is too large. The limit is 10 MB."),
});

export type UploadRequestInput = z.infer<typeof uploadRequestSchema>;

/** POST /api/uploads response: everything the browser needs to upload directly. */
export interface UploadTicket {
  bucket: string;
  path: string;
  token: string;
  signed_url: string;
  public_url: string;
  file_name: string;
  content_type: UploadMimeType;
  kind: "image" | "file";
}
