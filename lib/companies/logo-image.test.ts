import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

import { renderLogo } from "./logo-image";

vi.mock("server-only", () => ({}));

type Rgba = [number, number, number, number];

const CLEAR: Rgba = [0, 0, 0, 0];

/** A square of one colour, with an optional see-through border. */
function pixels(side: number, color: Rgba, border = 0): Buffer {
  const data = Buffer.alloc(side * side * 4);
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) {
      const edge =
        x < border || y < border || x >= side - border || y >= side - border;
      data.set(edge ? CLEAR : color, (y * side + x) * 4);
    }
  }
  return data;
}

function png(side: number, color: Rgba, border = 0): Promise<Buffer> {
  return sharp(pixels(side, color, border), {
    raw: { width: side, height: side, channels: 4 },
  })
    .png()
    .toBuffer();
}

function ico(image: Buffer, side: number, bits = 32): Buffer {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header[6] = side;
  header[7] = side;
  header.writeUInt16LE(bits, 12);
  header.writeUInt32LE(image.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, image]);
}

/** A 32-bit DIB as an ICO stores it: BGRA rows, then an AND mask. */
function dib(side: number, [r, g, b, a]: Rgba): Buffer {
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(side, 4);
  header.writeInt32LE(side * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  const colors = Buffer.alloc(side * side * 4);
  // Only the upper half is inked, so the icon is see-through.
  for (let at = colors.length / 2; at < colors.length; at += 4) {
    colors.set([b, g, r, a], at);
  }
  const mask = Buffer.alloc(Math.ceil(side / 32) * 4 * side);
  return Buffer.concat([header, colors, mask]);
}

async function decoded(dataUrl: string) {
  return sharp(Buffer.from(dataUrl.split(",")[1], "base64")).metadata();
}

/** An image drawn pixel by pixel. */
function draw(
  side: number,
  color: (x: number, y: number) => Rgba,
): Promise<Buffer> {
  const data = Buffer.alloc(side * side * 4);
  for (let y = 0; y < side; y += 1) {
    for (let x = 0; x < side; x += 1) data.set(color(x, y), (y * side + x) * 4);
  }
  return sharp(data, { raw: { width: side, height: side, channels: 4 } })
    .png()
    .toBuffer();
}

const BLUE: Rgba = [20, 90, 220, 255];
const WHITE: Rgba = [255, 255, 255, 255];

/** A blue disc with a white bar, on `surround`. */
function disc(surround: Rgba): Promise<Buffer> {
  return draw(64, (x, y) => {
    if (Math.hypot(x - 31.5, y - 31.5) > 28) return surround;
    return Math.abs(x - 32) < 4 && Math.abs(y - 32) < 14 ? WHITE : BLUE;
  });
}

/** A blue disc whose outer pixels fade out, as Ramp's icon does. */
function softDisc(): Promise<Buffer> {
  return draw(64, (x, y) => {
    const depth = 31 - Math.hypot(x - 31.5, y - 31.5);
    if (depth <= 0) return CLEAR;
    return [20, 90, 220, Math.min(255, Math.round(140 + depth * 20))];
  });
}

/** A plus sign on a see-through ground. */
function cross(color: Rgba): Promise<Buffer> {
  return draw(64, (x, y) =>
    (Math.abs(x - 32) < 6 && Math.abs(y - 32) < 24) ||
    (Math.abs(y - 32) < 6 && Math.abs(x - 32) < 24)
      ? color
      : CLEAR,
  );
}

async function pixel(dataUrl: string, x: number, y: number) {
  const { data, info } = await sharp(
    Buffer.from(dataUrl.split(",")[1], "base64"),
  )
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const at = (y * info.width + x) * 4;
  return [...data.subarray(at, at + 4)];
}

describe("renderLogo", () => {
  it("fills the corners of a disc with the disc's colour", async () => {
    for (const surround of [CLEAR, WHITE]) {
      const logo = await renderLogo(await disc(surround));
      const { width, height } = await decoded(logo!.dataUrl);

      expect(logo?.background).toBeNull();
      expect(width).toBe(height);
      expect(await pixel(logo!.dataUrl, 0, 0)).toEqual(BLUE);
      expect(await pixel(logo!.dataUrl, width! >> 1, height! >> 1)).toEqual(
        WHITE,
      );
    }
  });

  it("backs a light transparent mark with black and a dark one with white", async () => {
    const light = await renderLogo(await cross([250, 250, 250, 255]));
    const dark = await renderLogo(await cross([10, 20, 60, 255]));

    expect(light?.background).toBe("black");
    expect(dark?.background).toBe("white");
    expect((await pixel(dark!.dataUrl, 0, 0))[3]).toBe(0);
  });

  it("keeps an opaque square and shrinks a large one", async () => {
    const logo = await renderLogo(await png(400, BLUE));

    expect(logo?.background).toBeNull();
    expect(logo?.dataUrl).toMatch(/^data:image\/png;base64,/);
    expect(await decoded(logo!.dataUrl)).toMatchObject({ width: 128 });
    expect(await pixel(logo!.dataUrl, 0, 0)).toEqual(BLUE);
  });

  it("reads an SVG and draws it at full size", async () => {
    const logo = await renderLogo(
      Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24">' +
          '<circle cx="12" cy="12" r="10" fill="#fff"/></svg>',
      ),
    );

    expect(logo?.background).toBeNull();
    expect(await pixel(logo!.dataUrl, 0, 0)).toEqual(WHITE);
  });

  it("reads PNG and bitmap entries of an ICO", async () => {
    const fromPng = await renderLogo(
      ico(await png(32, [0, 0, 0, 255], 6), 32),
    );
    const fromBitmap = await renderLogo(ico(dib(32, WHITE), 32));

    expect(await pixel(fromPng!.dataUrl, 0, 0)).toEqual([0, 0, 0, 255]);
    expect(fromBitmap?.background).toBe("black");
  });

  it("returns null for unreadable, blank and tiny images", async () => {
    expect(await renderLogo(Buffer.from("<html>not found</html>"))).toBeNull();
    expect(await renderLogo(new Uint8Array())).toBeNull();
    expect(await renderLogo(await png(64, CLEAR))).toBeNull();
    expect(await renderLogo(await png(8, [0, 0, 0, 255]))).toBeNull();
    expect(await renderLogo(ico(Buffer.alloc(10), 32))).toBeNull();
  });
});

describe("renderLogo soft edges", () => {
  it("fills a disc whose edge is partly see-through", async () => {
    const logo = await renderLogo(await softDisc());
    expect(logo?.background).toBeNull();
    expect(await pixel(logo!.dataUrl, 0, 0)).toEqual(BLUE);
  });
});
