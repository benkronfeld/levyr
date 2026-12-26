/**
 * One-off: generates a bio for every person and company that has none, using
 * the app's own pipeline (lib/bio/service.ts), including usage recording.
 * Sequential, one attempt per record. Prints counts, ids, and failure reasons
 * only. Run from the repository root:
 *
 *   node scripts/backfill-bios.mjs --dry-run
 *   node scripts/backfill-bios.mjs
 */
import { fileURLToPath } from "node:url";

import { createServer, createServerModuleRunner } from "vite";

const PAGE_SIZE = 1_000;
const MAX_CONSECUTIVE_PROVIDER_FAILURES = 5;
const PROVIDER_REASONS = ["not_configured", "search_failed", "model_failed", "save_failed"];

const root = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--dry-run")) {
  console.error("Usage: node scripts/backfill-bios.mjs [--dry-run]");
  process.exit(1);
}
const dryRun = args.includes("--dry-run");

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

async function missingIds(admin, table) {
  const ids = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from(table)
      .select("id,bio")
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`reading ${table} failed: ${error.message}`);
    ids.push(...data.filter((row) => !row.bio?.trim()).map((row) => row.id));
    if (data.length < PAGE_SIZE) return ids;
  }
}

try {
  const { supabaseAdmin } = await runner.import("/lib/supabase/admin.ts");
  const admin = supabaseAdmin();
  const people = await missingIds(admin, "leads");
  const companies = await missingIds(admin, "companies");
  console.log(`people without a bio: ${people.length}`);
  console.log(`companies without a bio: ${companies.length}`);

  if (!dryRun) {
    const service = await runner.import("/lib/bio/service.ts");
    const jobs = [
      ...people.map((id) => ["person", "leads", id, service.generateLeadBio]),
      ...companies.map((id) => ["company", "companies", id, service.generateCompanyBio]),
    ];
    let generated = 0;
    let failed = 0;
    let consecutive = 0;

    for (const [kind, table, id, generate] of jobs) {
      let reason;
      try {
        const result = await generate(id);
        reason = result.reason;
        if (reason === null) {
          // The service's cache write is best-effort, so confirm it landed.
          const { data } = await admin.from(table).select("bio").eq("id", id).maybeSingle();
          if (!data?.bio?.trim()) reason = "save_failed";
        }
      } catch (error) {
        reason = error?.code ?? error?.name ?? "unknown_error";
      }

      if (reason === null) generated += 1;
      else {
        failed += 1;
        console.log(`failed ${kind} ${id}: ${reason}`);
      }

      consecutive = PROVIDER_REASONS.includes(reason) ? consecutive + 1 : 0;
      if (reason === "not_configured" || consecutive >= MAX_CONSECUTIVE_PROVIDER_FAILURES) {
        console.log("stopping: the provider or database keeps failing");
        process.exitCode = 1;
        break;
      }
    }

    console.log(`generated: ${generated}`);
    console.log(`failed: ${failed}`);
    console.log(`not attempted: ${jobs.length - generated - failed}`);
  }
} finally {
  await server.close();
}
