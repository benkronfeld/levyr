/**
 * Draws the stored company logos as the app shows them, to check them by eye:
 * one PNG contact sheet per 20 companies and an index.json.
 *
 *   npx tsx --conditions=react-server scripts/logo-sheet.ts <out-dir>
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const PER_SHEET = 20;
const COLUMNS = 4;
const TILE_WIDTH = 300;
const TILE_HEIGHT = 170;
const ICON = 96;
/** The app's card colour, behind a logo with no backdrop of its own. */
const CARD = "#1a1a1a";

interface Row {
  name_key: string;
  website: string | null;
  logo_url: string | null;
  logo_data: string | null;
  background: "black" | "white" | null;
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function text(value: string, y: number, size: number): string {
  const short = value.length > 40 ? `${value.slice(0, 39)}…` : value;
  return (
    `<text x="${TILE_WIDTH / 2}" y="${y}" font-family="Arial" ` +
    `font-size="${size}" text-anchor="middle" fill="#000">` +
    `${escapeXml(short)}</text>`
  );
}

async function icon(row: Row): Promise<Buffer> {
  const radius = Math.round(ICON * 0.22);
  const mask = Buffer.from(
    `<svg width="${ICON}" height="${ICON}"><rect width="${ICON}" ` +
      `height="${ICON}" rx="${radius}" fill="#fff"/></svg>`,
  );
  const background = row.background ?? CARD;
  let art: Buffer;
  if (row.logo_data !== null) {
    art = await sharp(Buffer.from(row.logo_data.split(",")[1], "base64"))
      .resize(ICON, ICON, { fit: "contain", background: "#0000" })
      .png()
      .toBuffer();
  } else {
    art = Buffer.from(
      `<svg width="${ICON}" height="${ICON}"><text x="50%" y="62%" ` +
        `font-family="Arial" font-size="36" text-anchor="middle" fill="#fff">` +
        `${escapeXml(row.name_key.slice(0, 1).toUpperCase())}</text></svg>`,
    );
  }
  return sharp({
    create: { width: ICON, height: ICON, channels: 4, background },
  })
    .composite([{ input: art }, { input: mask, blend: "dest-in" }])
    .png()
    .toBuffer();
}

async function main(): Promise<void> {
  const out = process.argv[2];
  if (!out) throw new Error("Usage: logo-sheet.ts <out-dir>");
  process.loadEnvFile(".env");
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false } },
  );

  const rows: Row[] = [];
  for (let from = 0; ; from += 1_000) {
    const { data, error } = await supabase
      .from("company_logos")
      .select("name_key,website,logo_url,logo_data,background")
      .order("name_key")
      .range(from, from + 999);
    if (error) throw new Error(`company_logos read failed: ${error.code}`);
    rows.push(...(data as Row[]));
    if (data.length < 1_000) break;
  }

  mkdirSync(out, { recursive: true });
  const index = [];
  for (let start = 0; start < rows.length; start += PER_SHEET) {
    const sheet = `sheet-${start / PER_SHEET + 1}.png`;
    const batch = rows.slice(start, start + PER_SHEET);
    const layers = [];
    for (const [i, row] of batch.entries()) {
      const left = (i % COLUMNS) * TILE_WIDTH;
      const top = Math.floor(i / COLUMNS) * TILE_HEIGHT;
      layers.push({
        input: await icon(row),
        left: left + (TILE_WIDTH - ICON) / 2,
        top: top + 12,
      });
      layers.push({
        input: Buffer.from(
          `<svg width="${TILE_WIDTH}" height="52">` +
            text(row.name_key, 18, 16) +
            text(row.website ?? "no website", 40, 13) +
            `</svg>`,
        ),
        left,
        top: top + 114,
      });
      index.push({
        sheet,
        tile: i + 1,
        name: row.name_key,
        website: row.website,
        logo_url: row.logo_url,
        has_logo: row.logo_data !== null,
        background: row.background,
      });
    }
    await sharp({
      create: {
        width: COLUMNS * TILE_WIDTH,
        height: Math.ceil(batch.length / COLUMNS) * TILE_HEIGHT,
        channels: 4,
        // Grey, so both black and white icons stand out.
        background: "#9a9a9a",
      },
    })
      .composite(layers)
      .png()
      .toFile(path.join(out, sheet));
  }
  writeFileSync(path.join(out, "index.json"), JSON.stringify(index, null, 2));
  console.log(`${rows.length} companies, ${Math.ceil(rows.length / PER_SHEET)} sheets`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "logo sheet failed");
  process.exitCode = 1;
});
