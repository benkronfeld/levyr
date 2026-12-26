/**
 * Runs the public demo locally beside `npm run dev`, on port 3001. Production
 * variables from `.env` are blanked for this process, so the demo's own startup
 * guard passes and nothing here can reach real data.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

import { FORBIDDEN_DEMO_ENV } from "../lib/demo/mode.ts";

const env = { ...process.env, DEMO_MODE: "1", DEMO_DIST_DIR: ".next-demo" };
// Set but empty: Next.js does not let `.env` override an existing variable.
for (const name of FORBIDDEN_DEMO_ENV) env[name] = "";

const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
spawn(process.execPath, [next, "dev", "-p", "3001"], {
  env,
  stdio: "inherit",
}).on("exit", (code) => process.exit(code ?? 1));
