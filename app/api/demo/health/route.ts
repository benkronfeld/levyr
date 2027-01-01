import { json } from "@/lib/api/responses";
import { seedDemoState } from "@/lib/demo/fixtures";
import { readDemoStoreHealth } from "@/lib/demo/health";
import { FORBIDDEN_DEMO_ENV, isDemo } from "@/lib/demo/mode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GMAIL_ENV = [
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "TOKEN_ENCRYPTION_KEY",
] as const;

const unset = (name: string) => (process.env[name] ?? "").trim() === "";

function fixturesLoad(): boolean {
  try {
    const state = seedDemoState(new Date());
    return Object.values(state).some(
      (value) => Array.isArray(value) && value.length > 0,
    );
  } catch {
    return false;
  }
}

/**
 * Public, and probed by production's two-day checks (M21). Booleans only: no
 * keys, variable names, counts or visitor data.
 */
export async function GET(): Promise<Response> {
  if (!isDemo()) return new Response(null, { status: 404 });

  return json({
    demoMode: true,
    noGmailKey: GMAIL_ENV.every(unset),
    noProductionEnv: FORBIDDEN_DEMO_ENV.every(unset),
    fixtures: fixturesLoad(),
    ...(await readDemoStoreHealth()),
  });
}
