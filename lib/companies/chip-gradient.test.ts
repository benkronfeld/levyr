import { describe, expect, it } from "vitest";

import {
  extendGradient,
  fitGradient,
  type Rgb,
  type RimPixel,
} from "./chip-gradient";

const SIZE = 32;

function rim(colour: (x: number, y: number) => Rgb): RimPixel[] {
  const pixels: RimPixel[] = [];
  for (let i = 1; i < SIZE - 1; i += 1) {
    for (const [x, y] of [
      [i, 1],
      [i, SIZE - 2],
      [1, i],
      [SIZE - 2, i],
    ]) {
      pixels.push({ x, y, rgb: colour(x, y) });
    }
  }
  return pixels;
}

describe("fitGradient", () => {
  it("reads a left to right gradient", () => {
    const found = fitGradient(
      rim((x) => [x * 8, 0, 200]),
      SIZE,
    );
    expect(found).not.toBeNull();
    expect(Math.abs(found!.dx)).toBeCloseTo(1, 3);
    expect(Math.abs(found!.slope[0])).toBeCloseTo(8, 3);
    expect(found!.middle[0]).toBeCloseTo(124, 3);
  });

  it("leaves one colour and lettering alone", () => {
    expect(fitGradient(rim(() => [10, 20, 30]), SIZE)).toBeNull();
    expect(
      fitGradient(
        rim((x) => (x % 8 < 4 ? [0, 0, 0] : [255, 255, 255])),
        SIZE,
      ),
    ).toBeNull();
  });
});

describe("extendGradient", () => {
  it("matches the logo where it sits and carries on beyond it", () => {
    const gradient = fitGradient(
      rim((x) => [40 + x * 4, 0, 0]),
      SIZE,
    )!;
    const { background } = extendGradient(gradient, SIZE, {
      width: 160,
      height: 30,
      logoX: 19,
      logoY: 15,
      logoSide: 24,
    });
    expect(background).toContain("rgb(38 0 0) 7.0px");
    expect(background).toContain("rgb(166 0 0) 31.0px");
    expect(background).toContain("rgb(255 0 0) 160.0px");
  });
});
