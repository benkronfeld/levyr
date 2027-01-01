/**
 * Rewrites the location of existing leads and companies in the one format
 * (lib/location/format.ts). A dry run unless --apply is given. No paid call.
 * Run from the repository root:
 *
 *   node scripts/normalize-locations.mjs
 *   node scripts/normalize-locations.mjs --apply
 *
 * A city on its own is completed by one model call each (paid). With
 * --cities=<file> the proposals are saved there, and a later run with the same
 * file applies exactly what was reviewed.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { createServer, createServerModuleRunner } from "vite";

const PAGE_SIZE = 1000;
const TABLES = [
  { table: "leads", nameColumn: "full_name", contextColumn: "company" },
  { table: "companies", nameColumn: "name", contextColumn: "name" },
];

const root = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const citiesFlag = "--cities=";
if (args.some((arg) => arg !== "--apply" && !arg.startsWith(citiesFlag))) {
  console.error(
    "Usage: node scripts/normalize-locations.mjs [--apply] [--cities=<file>]",
  );
  process.exit(1);
}
const apply = args.includes("--apply");
const citiesFile = args
  .find((arg) => arg.startsWith(citiesFlag))
  ?.slice(citiesFlag.length);
const reviewed =
  citiesFile && existsSync(citiesFile)
    ? JSON.parse(readFileSync(citiesFile, "utf8"))
    : null;
const proposals = {};

process.loadEnvFile(`${root}.env`);

// Loads the TypeScript sources with the "@/" alias. No port is opened.
const server = await createServer({
  root,
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true },
  resolve: { tsconfigPaths: true },
  // Keeps `server-only` in Vite's hands so the stub below replaces it.
  ssr: { noExternal: ["server-only"] },
  plugins: [
    {
      // `server-only` throws outside a React server build; this is a server.
      name: "server-only-stub",
      enforce: "pre",
      resolveId: (id) => (id === "server-only" ? "\0server-only" : null),
      load: (id) => (id === "\0server-only" ? "export {};" : null),
    },
  ],
});
const runner = createServerModuleRunner(server.environments.ssr, { hmr: false });

/** Every row with a location, in id order so the pages do not overlap. */
async function readRows(db, table, columns) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await db
      .from(table)
      .select(`id, location, ${[...new Set(columns)].join(", ")}`)
      .not("location", "is", null)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`reading ${table} failed: ${error.message}`);
    rows.push(...data);
    if (data.length < PAGE_SIZE) return rows;
  }
}

try {
  const { supabaseAdmin } = await runner.import("/lib/supabase/admin.ts");
  const { planLocationBackfill } = await runner.import(
    "/lib/location/backfill.ts",
  );
  const { completeLocation } = await runner.import(
    "/lib/location/complete.ts",
  );
  const db = supabaseAdmin();

  console.log(
    "Note: this cannot tell values typed or imported by hand from generated\n" +
      "ones. Check every line below before running with --apply.\n",
  );
  console.log(apply ? "APPLYING changes." : "Dry run: nothing is written.");

  for (const { table, nameColumn, contextColumn } of TABLES) {
    const rows = await readRows(db, table, [nameColumn, contextColumn]);
    const { changes, unrecognized, cities } = planLocationBackfill(rows);
    const byId = new Map(rows.map((row) => [row.id, row]));
    const unresolved = [];
    for (const { id, location } of cities) {
      // A reviewed file is applied as it stands; nothing new is asked.
      const to = reviewed
        ? reviewed[id]?.from === location
          ? reviewed[id].to
          : location
        : await completeLocation(location, {
            context: byId.get(id)[contextColumn],
            unresolved: "keep",
          });
      if (to === location) {
        unresolved.push({ id, location });
      } else {
        changes.push({ id, from: location, to });
        proposals[id] = { from: location, to };
      }
    }
    const names = new Map(rows.map((row) => [row.id, row[nameColumn]]));
    const who = (id) => `${names.get(id)} (${id})`;

    console.log(
      `\n${table}: ${rows.length} with a location, ${changes.length} to change, ` +
        `${unrecognized.length} unrecognized, ${unresolved.length} cities not placed`,
    );
    for (const { id, location } of unresolved) {
      console.log(`  city not placed, kept | ${who(id)} | ${JSON.stringify(location)}`);
    }
    for (const { id, from, to } of changes) {
      const next =
        to === null ? "BLANK (the value is removed)" : JSON.stringify(to);
      console.log(`  change | ${who(id)} | ${JSON.stringify(from)} -> ${next}`);
    }
    for (const { id, location } of unrecognized) {
      console.log(
        `  unrecognized, kept | ${who(id)} | ${JSON.stringify(location)}`,
      );
    }
    if (!apply) continue;

    let updated = 0;
    let skipped = 0;
    let failed = 0;
    for (const { id, from, to } of changes) {
      // A value edited since it was read is left alone.
      const { data, error } = await db
        .from(table)
        .update({ location: to })
        .eq("id", id)
        .eq("location", from)
        .select("id");
      if (error) {
        failed += 1;
        process.exitCode = 1;
        console.error(`  failed | ${who(id)} | ${error.message}`);
      } else if (data.length === 0) {
        skipped += 1;
        console.log(`  skipped, changed since read | ${who(id)}`);
      } else {
        updated += 1;
      }
    }
    console.log(
      `${table}: ${updated} updated, ${skipped} skipped, ${failed} failed`,
    );
  }
  if (citiesFile && !reviewed) {
    writeFileSync(citiesFile, JSON.stringify(proposals, null, 2));
  }
} finally {
  await server.close();
}
