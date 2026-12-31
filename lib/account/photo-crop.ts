/**
 * The geometry of the profile photo's square crop. Pure and client-safe.
 * The round photo is the circle inscribed in that square.
 */

import { MAX_PHOTO_SCALE, type PhotoCrop } from "@/lib/account/photo";

export const DEFAULT_CROP: PhotoCrop = { x: 0.5, y: 0.5, scale: 1 };

/** An upright image's size in pixels. */
export interface Size {
  width: number;
  height: number;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function isPositive(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function hasArea(image: Size): boolean {
  return isPositive(image.width) && isPositive(image.height);
}

function sideAt(scale: number, image: Size): number {
  return Math.min(image.width, image.height) / scale;
}

/**
 * Keeps the zoom in range and the source square inside the image. An image with
 * no area has nothing to frame, so its crop is centered.
 */
export function clampCrop(crop: PhotoCrop, image: Size): PhotoCrop {
  const scale = clamp(
    finiteOr(crop.scale, DEFAULT_CROP.scale),
    1,
    MAX_PHOTO_SCALE,
  );
  if (!hasArea(image)) {
    return { x: DEFAULT_CROP.x, y: DEFAULT_CROP.y, scale };
  }

  const side = sideAt(scale, image);
  // Half the square, as a fraction of each dimension; never more than 0.5.
  const halfX = side / image.width / 2;
  const halfY = side / image.height / 2;
  return {
    x: clamp(finiteOr(crop.x, DEFAULT_CROP.x), halfX, 1 - halfX),
    y: clamp(finiteOr(crop.y, DEFAULT_CROP.y), halfY, 1 - halfY),
    scale,
  };
}

/** The square of the image, in image pixels, that the crop shows. */
export function sourceRect(
  crop: PhotoCrop,
  image: Size,
): { sx: number; sy: number; side: number } {
  if (!hasArea(image)) return { sx: 0, sy: 0, side: 0 };

  const { x, y, scale } = clampCrop(crop, image);
  const side = sideAt(scale, image);
  // Clamped again so rounding cannot put the square a fraction outside.
  return {
    sx: clamp(x * image.width - side / 2, 0, image.width - side),
    sy: clamp(y * image.height - side / 2, 0, image.height - side),
    side,
  };
}
