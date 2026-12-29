/** Shared by the profile page and its routes. Client-safe. */

import { z } from "zod";

import { optionalHttpUrlSchema } from "@/lib/validation/url";

export const DOCUMENTS_BUCKET = "profile-documents";
export const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024;
export const MAX_PHOTO_CHARS = 200_000;

const DOCUMENT_TYPES = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
} as const;

export const DOCUMENT_ACCEPT = ".pdf,.doc,.docx";

type Extension = keyof typeof DOCUMENT_TYPES;

/** By extension, since browsers often give Word files no MIME type. */
export function documentExtension(fileName: string): Extension | null {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  return Object.hasOwn(DOCUMENT_TYPES, extension)
    ? (extension as Extension)
    : null;
}

export function documentContentType(extension: Extension): string {
  return DOCUMENT_TYPES[extension];
}

export const profileUpdateSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .max(120, "Name must be 120 characters or fewer.")
      .transform((value) => value || null),
    photo: z
      .string()
      .max(MAX_PHOTO_CHARS, "That photo is too large.")
      .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/, "Choose a photo.")
      .nullable(),
    linkedin_url: optionalHttpUrlSchema,
    instagram_url: optionalHttpUrlSchema,
    github_url: optionalHttpUrlSchema,
    website_url: optionalHttpUrlSchema,
  })
  .partial();

export const documentUploadSchema = z.object({
  file_name: z
    .string()
    .trim()
    .min(1, "Choose a file.")
    .max(200, "File name is too long.")
    .refine(
      (name) => documentExtension(name) !== null,
      "Choose a PDF or Word file.",
    ),
  size: z
    .number()
    .int()
    .positive("The file is empty.")
    .max(MAX_DOCUMENT_BYTES, "The file is too large. The limit is 10 MB."),
});

export const documentRecordSchema = z.object({
  file_name: documentUploadSchema.shape.file_name,
  path: z.string().regex(/^[0-9a-f-]{36}\.(pdf|docx?)$/),
});
