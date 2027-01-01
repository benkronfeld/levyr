/** Browser side of the profile photo: decode, crop to the centre and save. */

import {
  isPhotoType,
  MAX_PHOTO_BYTES,
  PHOTO_OUTPUT_SIZE,
  type PhotoCrop,
} from "@/lib/account/photo";
import { DEFAULT_CROP, sourceRect } from "@/lib/account/photo-crop";
import { MAX_PHOTO_CHARS } from "@/lib/account/schema";
import type { Profile } from "@/lib/account/types";
import { friendlyApiErrorResponse } from "@/lib/api/error-copy";
import { UploadError, uploadToTicket } from "@/lib/uploads/client";

const UNREADABLE = "That file is not a photo this browser can read.";
const FAILED = "Something went wrong. Try again.";

/** A failure whose message is shown to the user as is. */
class PhotoError extends Error {}

export function photoErrorMessage(error: unknown): string {
  return error instanceof PhotoError || error instanceof UploadError
    ? error.message
    : FAILED;
}

/** Same limits the upload route enforces, checked before decoding. */
export function photoFileError(file: File): string | null {
  if (!isPhotoType(file.type)) return "Choose a PNG, JPEG or WebP photo.";
  if (file.size === 0) return "The file is empty.";
  if (file.size > MAX_PHOTO_BYTES) {
    return "The file is too large. The limit is 10 MB.";
  }
  return null;
}

/** Decodes upright, honoring a phone photo's orientation. Close it after use. */
async function decodePhoto(blob: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(blob, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoError(UNREADABLE);
  }
}

/** Draws the crop over the whole canvas. */
function drawCrop(
  canvas: HTMLCanvasElement,
  image: ImageBitmap,
  crop: PhotoCrop,
): void {
  const context = canvas.getContext("2d");
  if (!context) throw new PhotoError(FAILED);
  const { sx, sy, side } = sourceRect(crop, image);
  // JPEG has no transparency; keep clear areas white.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(
    image,
    sx,
    sy,
    side,
    side,
    0,
    0,
    canvas.width,
    canvas.height,
  );
}

/** The saved crop as a JPEG data URL small enough for the profile row. */
function renderCrop(image: ImageBitmap, crop: PhotoCrop): string {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PHOTO_OUTPUT_SIZE;
  drawCrop(canvas, image, crop);
  for (const quality of [0.92, 0.85, 0.75, 0.65, 0.5, 0.35]) {
    const data = canvas.toDataURL("image/jpeg", quality);
    if (data.length <= MAX_PHOTO_CHARS) return data;
  }
  throw new PhotoError("That photo is too detailed to save. Try another one.");
}

async function request<T>(
  url: string,
  method: string,
  body?: unknown,
): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => null);
  if (!response) {
    throw new PhotoError("Check your connection and try again.");
  }
  if (!response.ok) {
    throw new PhotoError(await friendlyApiErrorResponse(response));
  }
  return (await response.json()) as T;
}

/**
 * Saves a photo as chosen, cropped to its centre. The file goes straight to
 * Storage first; each attempt asks for a fresh ticket.
 */
export async function uploadPhoto(file: File): Promise<Profile> {
  const image = await decodePhoto(file);
  let photo: string;
  try {
    photo = renderCrop(image, DEFAULT_CROP);
  } finally {
    image.close();
  }
  const ticket = await request<Parameters<typeof uploadToTicket>[0]>(
    "/api/profile/photo/upload",
    "POST",
    { content_type: file.type, size: file.size },
  );
  await uploadToTicket(ticket, file);
  const result = await request<{ profile: Profile }>(
    "/api/profile/photo",
    "POST",
    { path: ticket.path, crop: DEFAULT_CROP, photo },
  );
  return result.profile;
}

export async function removePhoto(): Promise<Profile> {
  const result = await request<{ profile: Profile }>(
    "/api/profile/photo",
    "DELETE",
  );
  return result.profile;
}
