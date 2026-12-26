import "server-only";

import sharp from "sharp";

/** A logo ready to store and show inline. */
export interface RenderedLogo {
  /** `data:image/png;base64,…`, at most 128px on either side. */
  dataUrl: string;
  /**
   * The backdrop a transparent mark needs; null when the PNG brings its own,
   * including a colour baked around a solid shape.
   */
  background: "black" | "white" | null;
}

const MAX_SIDE = 128;
const MIN_SIDE = 16;
const MAX_INPUT_BYTES = 2 * 1024 * 1024;
const MAX_INPUT_PIXELS = 4096 * 4096;
/** Above this many PNG bytes, the image is reduced to a palette. */
const PALETTE_OVER_BYTES = 16 * 1024;
/** More than this share of see-through pixels needs a backdrop. */
const TRANSPARENT_SHARE = 0.05;
/** A solid shape may have this much of it cut out. */
const MAX_CUTOUT_SHARE = 0.35;
/** Margin around a see-through mark, as a share of the finished side. */
const MARK_MARGIN = 0.12;
/** Mean luma (0 to 1) above which a logo counts as light. */
const LIGHT_LUMA = 0.65;
/** Channel difference within which two pixels count as one colour. */
const COLOR_TOLERANCE = 40;
/** Pixels this close to a shape's outline are anti-aliased or its rim. */
const RIM = 4;

type Color = [number, number, number];

interface Pixels {
  data: Buffer;
  width: number;
  height: number;
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47];

interface Source {
  data: Uint8Array;
  /** Set for pixels already decoded here (ICO bitmaps). */
  raw?: { width: number; height: number; channels: 4 };
}

/** Decodes an ICO's bitmap entry (a DIB with no file header) to RGBA. */
function decodeIcoBitmap(entry: Buffer): Source | null {
  if (entry.length < 40) return null;
  const headerSize = entry.readUInt32LE(0);
  const width = entry.readInt32LE(4);
  // The stored height covers the colour rows and the AND mask.
  const height = entry.readInt32LE(8) / 2;
  const bits = entry.readUInt16LE(14);
  if (headerSize < 40 || entry.readUInt32LE(16) !== 0) return null;
  if (![1, 4, 8, 24, 32].includes(bits)) return null;
  if (width < 1 || width > 256 || !Number.isInteger(height)) return null;
  if (height < 1 || height > 256) return null;

  const colors = bits <= 8 ? entry.readUInt32LE(32) || 1 << bits : 0;
  const pixelStart = headerSize + colors * 4;
  const stride = Math.ceil((width * bits) / 32) * 4;
  const maskStride = Math.ceil(width / 32) * 4;
  const maskStart = pixelStart + stride * height;
  if (maskStart > entry.length) return null;
  const hasMask = maskStart + maskStride * height <= entry.length;

  const data = Buffer.alloc(width * height * 4);
  let hasAlpha = false;

  for (let y = 0; y < height; y += 1) {
    // Rows are stored bottom up.
    const row = pixelStart + (height - 1 - y) * stride;
    for (let x = 0; x < width; x += 1) {
      let from: number;
      if (bits >= 24) {
        from = row + x * (bits / 8);
      } else {
        const byte = entry[row + Math.floor((x * bits) / 8)];
        const shift = 8 - bits - ((x * bits) % 8);
        const index = (byte >> shift) & ((1 << bits) - 1);
        if (index >= colors) return null;
        from = headerSize + index * 4;
      }
      const to = (y * width + x) * 4;
      data[to] = entry[from + 2];
      data[to + 1] = entry[from + 1];
      data[to + 2] = entry[from];
      data[to + 3] = bits === 32 ? entry[from + 3] : 255;
      if (bits === 32 && data[to + 3] > 0) hasAlpha = true;
    }
  }

  // Without an alpha channel, the AND mask says which pixels are see-through.
  if (!hasAlpha) {
    for (let y = 0; y < height; y += 1) {
      const row = maskStart + (height - 1 - y) * maskStride;
      for (let x = 0; x < width; x += 1) {
        const masked = hasMask && (entry[row + (x >> 3)] & (0x80 >> (x % 8)));
        data[(y * width + x) * 4 + 3] = masked ? 0 : 255;
      }
    }
  }

  return { data, raw: { width, height, channels: 4 } };
}

/** The ICO's readable images, largest and deepest first. */
function icoSources(file: Buffer): Source[] {
  const count = file.readUInt16LE(4);
  const entries: { side: number; bits: number; image: Buffer }[] = [];

  for (let index = 0; index < count; index += 1) {
    const at = 6 + index * 16;
    if (at + 16 > file.length) break;
    const size = file.readUInt32LE(at + 8);
    const offset = file.readUInt32LE(at + 12);
    if (size === 0 || offset + size > file.length) continue;
    entries.push({
      // A stored 0 means 256.
      side: file[at] || 256,
      bits: file.readUInt16LE(at + 6),
      image: file.subarray(offset, offset + size),
    });
  }

  return entries
    .sort((a, b) => b.side - a.side || b.bits - a.bits)
    .flatMap(({ image }) => {
      if (PNG_SIGNATURE.every((byte, i) => image[i] === byte)) {
        return [{ data: image }];
      }
      const decoded = decodeIcoBitmap(image);
      return decoded === null ? [] : [decoded];
    });
}

function isIco(file: Buffer): boolean {
  return file.length >= 6 && file.readUInt32LE(0) === 0x00010000;
}

function near(data: Buffer, at: number, color: Color): boolean {
  return color.every(
    (value, i) => Math.abs(data[at + i] - value) <= COLOR_TOLERANCE,
  );
}

/** The one colour of these pixels, or null when too many differ from it. */
function commonColor(
  data: Buffer,
  indexes: number[],
  share: number,
  minAlpha = 230,
): Color | null {
  if (indexes.length === 0) return null;
  // The median of each channel is not pulled off by a minority of pixels.
  const color = [0, 1, 2].map((channel) => {
    const values = indexes.map((index) => data[index * 4 + channel]);
    values.sort((a, b) => a - b);
    return values[values.length >> 1];
  }) as Color;

  const matching = indexes.filter(
    (index) => data[index * 4 + 3] > minAlpha && near(data, index * 4, color),
  );
  return matching.length >= indexes.length * share ? color : null;
}

function borderIndexes({ width, height }: Pixels): number[] {
  const indexes: number[] = [];
  for (let x = 0; x < width; x += 1) {
    indexes.push(x, (height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y += 1) {
    indexes.push(y * width, y * width + width - 1);
  }
  return indexes;
}

function neighbors(index: number, { width, height }: Pixels): number[] {
  const x = index % width;
  const y = (index - x) / width;
  const result: number[] = [];
  if (x > 0) result.push(index - 1);
  if (x < width - 1) result.push(index + 1);
  if (y > 0) result.push(index - width);
  if (y < height - 1) result.push(index + width);
  return result;
}

/** Marks what surrounds the artwork: see-through or backdrop, from the edge. */
function findOutside(image: Pixels, backdrop: Color | null): Uint8Array {
  const { data } = image;
  const outside = new Uint8Array(image.width * image.height);
  const queue: number[] = [];
  const visit = (index: number) => {
    if (outside[index]) return;
    const clear = data[index * 4 + 3] < 128;
    if (!clear && !(backdrop && near(data, index * 4, backdrop))) return;
    outside[index] = 1;
    queue.push(index);
  };
  for (const index of borderIndexes(image)) visit(index);
  while (queue.length > 0) {
    for (const next of neighbors(queue.pop()!, image)) visit(next);
  }
  return outside;
}

/**
 * A logo that is its own solid circle or square, redrawn as a full square in
 * its rim colour so no corners or ring show. Null for any other artwork.
 */
function fillShape(image: Pixels, outside: Uint8Array): Pixels | null {
  const { data, width, height } = image;
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  let area = 0;
  let clear = 0;

  for (let index = 0; index < outside.length; index += 1) {
    if (outside[index]) continue;
    const x = index % width;
    const y = (index - x) / width;
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    area += 1;
    if (data[index * 4 + 3] < 128) clear += 1;
  }

  const w = right - left + 1;
  const h = bottom - top + 1;
  if (area === 0 || Math.min(w, h) < MIN_SIDE) return null;
  // Mostly holes make it a mark, and only a near-square outline can fill.
  if (clear > area * MAX_CUTOUT_SHARE || w / h < 0.9 || w / h > 1.11) return null;

  let offCircle = 0;
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const dx = (x - left + 0.5) / w - 0.5;
      const dy = (y - top + 0.5) / h - 0.5;
      const inCircle = dx * dx + dy * dy <= 0.25;
      if (inCircle === Boolean(outside[y * width + x])) offCircle += 1;
    }
  }
  const circle = offCircle <= w * h * 0.05;
  const square = area >= w * h * 0.9;
  if (!circle && !square) return null;

  // Distance in from the outline, for the pixels within the rim.
  const depth = new Uint8Array(outside.length);
  let front: number[] = [];
  for (let index = 0; index < outside.length; index += 1) {
    if (outside[index]) continue;
    const next = neighbors(index, image);
    if (next.length < 4 || next.some((other) => outside[other])) {
      depth[index] = 1;
      front.push(index);
    }
  }
  const rim: number[] = [];
  for (let step = 2; step <= RIM; step += 1) {
    const following: number[] = [];
    for (const index of front) {
      for (const other of neighbors(index, image)) {
        if (outside[other] || depth[other]) continue;
        depth[other] = step;
        following.push(other);
        rim.push(other);
      }
    }
    front = following;
  }

  // A soft edge is partly see-through but already the right colour.
  const color = commonColor(data, rim, 0.85, 127);
  if (color === null) return null;

  // A cut-out glyph keeps its contrast; anything else blends into the fill.
  const behind: Color =
    clear <= area * 0.05
      ? color
      : brightness(color) > 0.5
        ? [0, 0, 0]
        : [255, 255, 255];

  const side = Math.max(w, h);
  const square4 = Buffer.alloc(side * side * 4);
  for (let at = 0; at < square4.length; at += 4) {
    square4.set([...color, 255], at);
  }
  for (let y = top; y <= bottom; y += 1) {
    for (let x = left; x <= right; x += 1) {
      const index = y * width + x;
      // The outermost two pixels blend into the old surround.
      if (outside[index] || depth[index] === 1 || depth[index] === 2) continue;
      const to =
        ((y - top + ((side - h) >> 1)) * side + x - left + ((side - w) >> 1)) *
        4;
      const alpha = data[index * 4 + 3] / 255;
      for (let i = 0; i < 3; i += 1) {
        square4[to + i] = Math.round(
          data[index * 4 + i] * alpha + behind[i] * (1 - alpha),
        );
      }
    }
  }
  return { data: square4, width: side, height: side };
}

function brightness([r, g, b]: Color): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/** A see-through mark with a margin, so rounded corners do not clip it. */
function padMark(image: Pixels): Pixels {
  const side = Math.round(
    Math.max(image.width, image.height) / (1 - 2 * MARK_MARGIN),
  );
  return place(image, side, Buffer.alloc(side * side * 4));
}

/** Copies the image into the middle of a square canvas. */
function place(image: Pixels, side: number, data: Buffer): Pixels {
  const x = (side - image.width) >> 1;
  const y = (side - image.height) >> 1;
  for (let row = 0; row < image.height; row += 1) {
    image.data.copy(
      data,
      ((row + y) * side + x) * 4,
      row * image.width * 4,
      (row + 1) * image.width * 4,
    );
  }
  return { data, width: side, height: side };
}

/** An opaque image on a plain backdrop, extended to a square in that colour. */
function padSquare(image: Pixels, color: Color): Pixels {
  const side = Math.max(image.width, image.height);
  const data = Buffer.alloc(side * side * 4);
  for (let at = 0; at < data.length; at += 4) data.set([...color, 255], at);
  return place(image, side, data);
}

async function renderSource(source: Source): Promise<RenderedLogo | null> {
  const options = { raw: source.raw, limitInputPixels: MAX_INPUT_PIXELS };
  const meta = await sharp(source.data, options).metadata();
  const side = Math.max(meta.width ?? 0, meta.height ?? 0);
  if (side === 0) return null;

  // A vector is drawn at the target size; a small raster is too coarse to use.
  const isSvg = meta.format === "svg";
  if (!isSvg && side < MIN_SIDE) return null;
  const density = isSvg
    ? Math.min(2400, Math.max(1, (72 * MAX_SIDE) / side))
    : undefined;

  const { data, info } = await sharp(source.data, { ...options, density })
    .toColourspace("srgb")
    .ensureAlpha()
    .resize(MAX_SIDE, MAX_SIDE, { fit: "inside", withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true });

  let seeThrough = 0;
  let weight = 0;
  let luma = 0;
  for (let at = 0; at < data.length; at += 4) {
    const alpha = data[at + 3] / 255;
    if (alpha < 0.98) seeThrough += 1;
    weight += alpha;
    luma +=
      (alpha *
        (0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2])) /
      255;
  }

  const pixels = info.width * info.height;
  // Under 1% ink is a blank placeholder.
  if (weight < pixels * 0.01) return null;

  const image = { data, width: info.width, height: info.height };
  const backdrop = commonColor(data, borderIndexes(image), 0.9);
  const shape = fillShape(image, findOutside(image, backdrop));

  let output: Pixels = shape ?? image;
  let background: RenderedLogo["background"] = null;
  if (shape === null) {
    if (backdrop !== null) {
      output = padSquare(image, backdrop);
    } else if (seeThrough / pixels > TRANSPARENT_SHARE) {
      background = luma / weight > LIGHT_LUMA ? "black" : "white";
      output = padMark(image);
    }
  }

  const raw = {
    raw: {
      width: output.width,
      height: output.height,
      channels: 4 as const,
    },
  };
  let png = await sharp(output.data, raw)
    .png({ compressionLevel: 9 })
    .toBuffer();
  if (png.length > PALETTE_OVER_BYTES) {
    png = await sharp(output.data, raw)
      .png({ compressionLevel: 9, palette: true })
      .toBuffer();
  }

  return {
    dataUrl: `data:image/png;base64,${png.toString("base64")}`,
    background,
  };
}

/**
 * Normalizes a downloaded icon (PNG, JPEG, WebP, GIF, SVG or ICO) to a small
 * PNG. Null when it cannot be read or is too small or blank to show.
 */
export async function renderLogo(
  bytes: Uint8Array,
): Promise<RenderedLogo | null> {
  if (bytes.length === 0 || bytes.length > MAX_INPUT_BYTES) return null;
  const file = Buffer.from(bytes);

  for (const source of isIco(file) ? icoSources(file) : [{ data: file }]) {
    try {
      const logo = await renderSource(source);
      if (logo !== null) return logo;
    } catch {
      // Not an image this can read; an ICO may still hold another.
    }
  }
  return null;
}
