/**
 * Continues a logo's gradient past its edges, for the card around it. Pure and
 * client-safe.
 */

export type Rgb = [number, number, number];

/** A pixel on the logo's rim, in sample coordinates. */
export interface RimPixel {
  x: number;
  y: number;
  rgb: Rgb;
}

export interface Gradient {
  /** The colour in the middle of the logo. */
  middle: Rgb;
  /** Unit direction of the change; y points down. */
  dx: number;
  dy: number;
  /** Change per sample pixel along that direction. */
  slope: Rgb;
}

/** Less change than this across the logo reads as one colour. */
const MIN_CHANGE = 24;
/** More scatter than this is a picture or lettering, not a gradient. */
const MAX_SCATTER = 28;

/**
 * The straight gradient that best explains the rim, or null when the rim is one
 * colour or is not a gradient. `size` is the sample's width; the pixels must go
 * all the way round, evenly.
 */
export function fitGradient(
  pixels: readonly RimPixel[],
  size: number,
): Gradient | null {
  if (pixels.length < 8) return null;
  const centre = (size - 1) / 2;
  const n = pixels.length;
  const meanX = pixels.reduce((sum, p) => sum + p.x, 0) / n;
  const meanY = pixels.reduce((sum, p) => sum + p.y, 0) / n;
  let xx = 0;
  let yy = 0;
  let xy = 0;
  for (const p of pixels) {
    xx += (p.x - meanX) ** 2;
    yy += (p.y - meanY) ** 2;
    xy += (p.x - meanX) * (p.y - meanY);
  }
  const det = xx * yy - xy * xy;
  if (det === 0) return null;

  const planes = [0, 1, 2].map((channel) => {
    const mean = pixels.reduce((sum, p) => sum + p.rgb[channel], 0) / n;
    let xv = 0;
    let yv = 0;
    for (const p of pixels) {
      xv += (p.x - meanX) * (p.rgb[channel] - mean);
      yv += (p.y - meanY) * (p.rgb[channel] - mean);
    }
    const b = (xv * yy - yv * xy) / det;
    const c = (yv * xx - xv * xy) / det;
    return { mean, b, c };
  });

  let error = 0;
  for (const p of pixels) {
    planes.forEach(({ mean, b, c }, channel) => {
      const fitted = mean + b * (p.x - meanX) + c * (p.y - meanY);
      error += (p.rgb[channel] - fitted) ** 2;
    });
  }
  if (Math.sqrt(error / (n * 3)) > MAX_SCATTER) return null;

  // The one direction that carries most of the change in all three channels.
  const sum = (pick: (plane: { b: number; c: number }) => number) =>
    planes.reduce((total, plane) => total + pick(plane), 0);
  const angle =
    0.5 *
    Math.atan2(
      2 * sum((p) => p.b * p.c),
      sum((p) => p.b * p.b) - sum((p) => p.c * p.c),
    );
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const slope = planes.map(({ b, c }) => b * dx + c * dy) as Rgb;
  if (Math.max(...slope.map(Math.abs)) * size < MIN_CHANGE) return null;

  const middle = planes.map(
    ({ mean, b, c }) => mean + b * (centre - meanX) + c * (centre - meanY),
  ) as Rgb;
  return { middle, dx, dy, slope };
}

export interface Box {
  width: number;
  height: number;
  /** The logo's centre and side, inside the card. */
  logoX: number;
  logoY: number;
  logoSide: number;
}

const clamp = (value: number) => Math.round(Math.min(255, Math.max(0, value)));

export const css = (rgb: Rgb) => `rgb(${rgb.map(clamp).join(" ")})`;

/**
 * A CSS gradient over the card that matches the logo where the logo sits and
 * carries on, more gently, out to every side.
 */
export function extendGradient(
  { middle, dx, dy, slope }: Gradient,
  size: number,
  { width, height, logoX, logoY, logoSide }: Box,
): { background: string; average: Rgb } {
  const scale = size / logoSide;
  // Where the logo starts and ends along the gradient, from its own centre.
  const half = (logoSide / 2) * (Math.abs(dx) + Math.abs(dy));
  const at = (t: number) =>
    middle.map((value, i) => value + slope[i] * scale * t) as Rgb;

  // CSS measures along a line through the card's centre.
  const length = Math.abs(width * dx) + Math.abs(height * dy);
  const logo =
    length / 2 + (logoX - width / 2) * dx + (logoY - height / 2) * dy;
  const near = logo - half;
  const far = logo + half;

  const stops: [Rgb, number][] = [
    [at(-half * 1.5), Math.min(0, near)],
    [at(-half), near],
    [at(half), far],
    [at(half * 2.5), Math.max(length, far)],
  ];
  // The CSS angle points up at 0 and turns clockwise.
  const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const list = stops
    .map(([rgb, px]) => `${css(rgb)} ${px.toFixed(1)}px`)
    .join(", ");
  return {
    background: `linear-gradient(${degrees.toFixed(1)}deg, ${list})`,
    average: [0, 1, 2].map(
      (i) => (clamp(stops[1][0][i]) + clamp(stops[3][0][i])) / 2,
    ) as Rgb,
  };
}
