import {
  css,
  extendGradient,
  fitGradient,
  type Rgb,
  type RimPixel,
} from "@/lib/companies/chip-gradient";

/** The logo is read at this width. */
const SAMPLE = 32;
/** Above this lightness, 0 to 255, the name is written in black. */
const LIGHT = 150;

const lightness = ([red, green, blue]: number[]) =>
  0.299 * red + 0.587 * green + 0.114 * blue;

/**
 * Colours a table chip for hovering with the background of the icon inside it:
 * the logo's own colour or gradient, or the initials circle's. Read from the
 * page when the pointer arrives, so a logo that loaded late is still seen.
 */
export function tintChip(cell: HTMLElement): void {
  const chip = cell.matches("[data-chip]")
    ? cell
    : cell.querySelector<HTMLElement>("[data-chip]");
  const icon = chip?.querySelector<HTMLElement>("[data-avatar]");
  if (!chip || !icon) return;

  const style = getComputedStyle(icon);
  const image = icon.querySelector("img");
  let background = style.backgroundColor;
  // Initials keep their own darker colour on top of their pastel.
  let text = style.color;

  if (image !== null && !image.hidden) {
    // A logo still loading leaves the neutral hover.
    if (!image.complete || image.naturalWidth === 0) return;
    const pixels = readPixels(image);
    if (pixels === undefined) return;

    const gradient = fitGradient(rimPixels(pixels), SAMPLE);
    let colour: number[];
    if (gradient !== null) {
      const box = chip.getBoundingClientRect();
      const logo = icon.getBoundingClientRect();
      // The card's outline sits one pixel outside the chip.
      const extended = extendGradient(gradient, SAMPLE, {
        width: box.width + 2,
        height: box.height + 2,
        logoX: logo.left - box.left + 1 + logo.width / 2,
        logoY: logo.top - box.top + 1 + logo.height / 2,
        logoSide: logo.width,
      });
      colour = extended.average;
      background = `${extended.background} border-box`;
    } else {
      const rgb = edgeColor(pixels);
      // A transparent mark sits on the image's own background.
      background =
        rgb === null ? getComputedStyle(image).backgroundColor : css(rgb);
      colour = rgb ?? background.match(/\d+/g)!.map(Number);
    }

    const light = lightness(colour);
    text = light > LIGHT ? "#000" : "#fff";
  }

  chip.style.setProperty("--chip-bg", background);
  chip.style.setProperty("--chip-fg", text);
}

/** Undefined when the image may not be read (another site's file). */
function readPixels(image: HTMLImageElement): Uint8ClampedArray | undefined {
  const canvas = document.createElement("canvas");
  canvas.width = SAMPLE;
  canvas.height = SAMPLE;
  const context = canvas.getContext("2d");
  if (context === null) return undefined;
  context.drawImage(image, 0, 0, SAMPLE, SAMPLE);
  try {
    return context.getImageData(0, 0, SAMPLE, SAMPLE).data;
  } catch {
    return undefined;
  }
}

function pixelAt(data: Uint8ClampedArray, x: number, y: number) {
  const i = (y * SAMPLE + x) * 4;
  return { rgb: [data[i], data[i + 1], data[i + 2]] as Rgb, alpha: data[i + 3] };
}

/**
 * The opaque pixels just inside the logo's edge, all the way round. Empty unless
 * nearly the whole rim is opaque: a mark on transparency has no gradient to
 * carry on.
 */
function rimPixels(data: Uint8ClampedArray): RimPixel[] {
  const pixels: RimPixel[] = [];
  const low = 1;
  const high = SAMPLE - 2;
  let total = 0;
  // The corners are left out: a rounded logo has none.
  for (let i = 4; i < SAMPLE - 4; i += 1) {
    for (const [x, y] of [
      [i, low],
      [i, high],
      [low, i],
      [high, i],
    ]) {
      total += 1;
      const { rgb, alpha } = pixelAt(data, x, y);
      if (alpha > 250) pixels.push({ x, y, rgb });
    }
  }
  return pixels.length >= total * 0.9 ? pixels : [];
}

/** The colour around a logo's edge; null when the edge is transparent. */
function edgeColor(data: Uint8ClampedArray): Rgb | null {
  const middle = SAMPLE / 2;
  for (const [x, y] of [
    [middle, 1],
    [1, middle],
    [SAMPLE - 2, middle],
    [middle, SAMPLE - 2],
  ]) {
    const { rgb, alpha } = pixelAt(data, x, y);
    if (alpha > 250) return rgb;
  }
  return null;
}
