/** The profile photo's shared limits and request shapes. Client-safe. */

import { z } from "zod";

import { MAX_PHOTO_CHARS } from "@/lib/account/schema";

export const PHOTOS_BUCKET = "profile-photos";
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
/** The saved crop is a square of this many pixels. */
export const PHOTO_OUTPUT_SIZE = 512;
export const MAX_PHOTO_SCALE = 5;

export const PHOTO_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
} as const;

export type PhotoType = keyof typeof PHOTO_TYPES;

export const PHOTO_ACCEPT = Object.keys(PHOTO_TYPES).join(",");

export function isPhotoType(type: string): type is PhotoType {
  return Object.hasOwn(PHOTO_TYPES, type);
}

/**
 * `x` and `y` are the crop's center as fractions of the upright image; `scale`
 * is the zoom, where 1 fits the image's shorter side to the circle.
 */
export const photoCropSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  scale: z.number().min(1).max(MAX_PHOTO_SCALE),
});

export type PhotoCrop = z.infer<typeof photoCropSchema>;

const photoDataSchema = z
  .string()
  .max(MAX_PHOTO_CHARS, "That photo is too large.")
  .regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/, "Choose a photo.");

/** POST /api/profile/photo/upload */
export const photoUploadSchema = z.object({
  content_type: z.enum(
    Object.keys(PHOTO_TYPES) as [PhotoType, ...PhotoType[]],
    "Choose a PNG, JPEG or WebP photo.",
  ),
  size: z
    .number()
    .int()
    .positive("The file is empty.")
    .max(MAX_PHOTO_BYTES, "The file is too large. The limit is 10 MB."),
});

/** POST /api/profile/photo: a newly uploaded original and its crop. */
export const photoSaveSchema = z.object({
  path: z.string().regex(/^[0-9a-f-]{36}\.(png|jpg|webp)$/),
  crop: photoCropSchema,
  photo: photoDataSchema,
});
