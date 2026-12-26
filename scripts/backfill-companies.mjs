/**
 * Fills website, location, size, bio and logo for every company people name and
 * every saved company missing any of them (lib/companies/ensure.ts), with usage
 * recording. Only empty fields are written. Run from the repository root:
 *
 *   node scripts/backfill-companies.mjs --dry-run [--force-logos]
 *   node scripts/backfill-companies.mjs [--force-logos]
 *
 * --dry-run makes no paid call and no write. --force-logos also covers complete
 * companies and re-renders every stored logo.
 */
import { fileURLToPath } from "node:url";

import { createServer, createServerModuleRunner } from "vite";

const MAX_CONSECUTIVE_FAILURES = 5;

const root = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--dry-run" && arg !== "--force-logos")) {
  console.error(
    "Usage: node scripts/backfill-companies.mjs [--dry-run] [--force-logos]",
  );
  process.exit(1);
}
const dryRun = args.includes("--dry-run");
const forceLogos = args.includes("--force-logos");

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

try {
  const ensure = await runner.import("/lib/companies/ensure.ts");
  const all = [...(await ensure.readNamedCompanies()).values()]
    .filter((company) => forceLogos || ensure.isIncomplete(company))
    .sort((a, b) => a.name.localeCompare(b.name));
  console.log(`companies to process: ${all.length}`);

  if (dryRun) {
    let searches = 0;
    let facts = 0;
    let bios = 0;
    for (const company of all) {
      const known = ensure.knownWebsite(company);
      if (known === null) searches += 1;
      const { row } = company;
      const missing = ["website", "location", "size", "bio"].filter(
        (field) => !row?.[field],
      );
      if (!row?.location || !row?.size) facts += 1;
      if (!row?.bio) bios += 1;
      console.log(
        `${company.name} | people ${company.people.length} | ` +
          `${row === null ? "new row" : row.listed ? "listed" : "unlisted"} | ` +
          `${known ? `${known.website} (${known.reason})` : "search needed"} | ` +
          `empty: ${missing.join(",") || "none"}`,
      );
    }
    console.log(
      `estimated Tavily credits (at most): ${searches + facts + bios}` +
        ` = ${searches} website + ${facts} location/size + ${bios} bio`,
    );
  } else {
    let failures = 0;
    for (const company of all) {
      try {
        const report = await ensure.ensureCompany(company, {
          forceLogo: forceLogos,
        });
        failures = 0;
        console.log(
          `${report.name} | ${report.website ?? "no website"} (${report.reason}) | ` +
            `filled: ${report.filled.join(",") || "none"} | ` +
            `logo: ${report.logo ? "yes" : "no"}`,
        );
      } catch (error) {
        failures += 1;
        console.log(`${company.name} | failed: ${error.name}`);
        if (failures >= MAX_CONSECUTIVE_FAILURES) {
          console.log("stopping after repeated failures");
          process.exitCode = 1;
          break;
        }
      }
    }
  }
} finally {
  await server.close();
}
