/**
 * The open pixel's single response body.
 *
 * This is the canonical 1x1 transparent GIF89a: 43 bytes, a two-entry global
 * color table (black + white), and a graphics control extension with no
 * transparency flag, so every client renders nothing at all. Kept as bytes
 * (never generated) so the response is byte-identical every time.
 */
const GIF_BYTE_VALUES = [
  0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
  0x01, 0x00, // width: 1
  0x01, 0x00, // height: 1
  0x80, // global color table, 2 entries
  0x00, // background color index
  0x00, // pixel aspect ratio
  0x00, 0x00, 0x00, // color 0: black
  0xff, 0xff, 0xff, // color 1: white
  0x21, 0xf9, 0x04, 0x01, 0x00, 0x00, 0x00, 0x00, // graphic control ext
  0x2c, // image separator
  0x00, 0x00, 0x00, 0x00, // left, top
  0x01, 0x00, 0x01, 0x00, // width, height
  0x00, // no local color table, not interlaced
  0x02, // LZW minimum code size
  0x02, // data sub-block length
  0x44, 0x01, // LZW data
  0x00, // block terminator
  0x3b, // trailer
] as const;

/** The 43-byte 1x1 transparent GIF returned by the open pixel. */
export const TRANSPARENT_GIF: Buffer = Buffer.from(GIF_BYTE_VALUES);

/** Length of the pixel body, exported so callers/tests can assert it. */
export const GIF_BYTES = TRANSPARENT_GIF.byteLength;

/**
 * A response that always tells a mail client "nothing to see" and can never be
 * cached or content-sniffed into something else.
 */
export function gifResponse(): Response {
  return new Response(new Uint8Array(TRANSPARENT_GIF), {
    status: 200,
    headers: {
      "Content-Type": "image/gif",
      "Content-Length": String(GIF_BYTES),
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
      Expires: "0",
      "X-Content-Type-Options": "nosniff",
      "Access-Control-Allow-Origin": "*",
    },
  });
}
