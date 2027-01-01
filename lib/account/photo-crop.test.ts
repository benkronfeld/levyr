import { describe, expect, it } from "vitest";

import { MAX_PHOTO_SCALE, photoCropSchema, type PhotoCrop } from "./photo";
import {
  clampCrop,
  DEFAULT_CROP,
  sourceRect,
  type Size,
} from "./photo-crop";

const landscape: Size = { width: 4000, height: 3000 };
const portrait: Size = { width: 3000, height: 4000 };
const square: Size = { width: 1000, height: 1000 };

function expectValid(crop: PhotoCrop, image: Size) {
  expect(photoCropSchema.safeParse(crop).success).toBe(true);
  const { sx, sy, side } = sourceRect(crop, image);
  expect(sx).toBeGreaterThanOrEqual(0);
  expect(sy).toBeGreaterThanOrEqual(0);
  expect(sx + side).toBeLessThanOrEqual(image.width + 1e-9);
  expect(sy + side).toBeLessThanOrEqual(image.height + 1e-9);
}

describe("sourceRect", () => {
  it("takes the centered square of a landscape, portrait or square image", () => {
    expect(sourceRect(DEFAULT_CROP, landscape)).toEqual({
      sx: 500,
      sy: 0,
      side: 3000,
    });
    expect(sourceRect(DEFAULT_CROP, portrait)).toEqual({
      sx: 0,
      sy: 500,
      side: 3000,
    });
    expect(sourceRect(DEFAULT_CROP, square)).toEqual({
      sx: 0,
      sy: 0,
      side: 1000,
    });
  });

  it("shrinks the square as the zoom grows", () => {
    expect(sourceRect({ x: 0.5, y: 0.5, scale: 2 }, square)).toEqual({
      sx: 250,
      sy: 250,
      side: 500,
    });
  });
});

describe("clampCrop", () => {
  it("stops at each edge of the image", () => {
    const low = clampCrop({ x: 0, y: 0, scale: 1 }, landscape);
    expect(low).toEqual({ x: 0.375, y: 0.5, scale: 1 });
    const high = clampCrop({ x: 1, y: 1, scale: 1 }, landscape);
    expect(high).toEqual({ x: 0.625, y: 0.5, scale: 1 });
    expect(clampCrop({ x: 0, y: 1, scale: 1 }, portrait)).toEqual({
      x: 0.5,
      y: 0.625,
      scale: 1,
    });
  });

  it("limits the zoom", () => {
    expect(clampCrop({ x: 0.5, y: 0.5, scale: 0.2 }, square).scale).toBe(1);
    expect(clampCrop({ x: 0.5, y: 0.5, scale: 50 }, square).scale).toBe(
      MAX_PHOTO_SCALE,
    );
  });

  it("falls back to the default for non-finite values", () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(clampCrop({ x: bad, y: bad, scale: bad }, landscape)).toEqual(
        DEFAULT_CROP,
      );
    }
  });

  it("stays valid and stable on awkward sizes", () => {
    const sizes: Size[] = [
      { width: 1, height: 1 },
      { width: 1, height: 9999 },
      { width: 4031, height: 3023 },
      { width: 997, height: 331 },
    ];
    for (const image of sizes) {
      for (const scale of [1, 1.1, 3.3, MAX_PHOTO_SCALE]) {
        for (const at of [-1, 0, 0.3333333, 1, 2]) {
          const crop = clampCrop({ x: at, y: at, scale }, image);
          expectValid(crop, image);
          expect(clampCrop(crop, image)).toEqual(crop);
        }
      }
    }
  });
});

describe("an image with no area", () => {
  const empty: Size[] = [
    { width: 0, height: 0 },
    { width: 0, height: 100 },
    { width: 100, height: NaN },
  ];

  it("returns finite, valid results", () => {
    for (const image of empty) {
      const crop = { x: 0.2, y: 0.9, scale: 3 };
      const centered = { x: 0.5, y: 0.5, scale: 3 };
      expect(clampCrop(crop, image)).toEqual(centered);
      expect(sourceRect(crop, image)).toEqual({ sx: 0, sy: 0, side: 0 });
    }
  });
});
