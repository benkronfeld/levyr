/**
 * True on the public demo deployment only (M13). Server only: `DEMO_MODE` is
 * not exposed to the browser.
 */
export function isDemo(): boolean {
  return process.env.DEMO_MODE === "1";
}

/** Variables that reach production data, mail or paid providers. */
export const FORBIDDEN_DEMO_ENV = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "OWNER_EMAIL",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "TOKEN_ENCRYPTION_KEY",
  "CRON_SECRET",
  "MCP_ISSUER_URL",
  "MCP_TOKEN_SIGNING_KEY",
  // Retired, but still a paid key.
  "GENERECT_API_KEY",
  "HUNTER_API_KEY",
  "TAVILY_API_KEY",
  "PIXEL_BASE_URL",
] as const;

/**
 * Fails closed: the demo must not build or start while any production variable
 * is set. The error names variables, never their values.
 */
export function assertDemoEnv(): void {
  if (!isDemo()) return;
  const set = FORBIDDEN_DEMO_ENV.filter(
    (name) => (process.env[name] ?? "").trim() !== "",
  );
  if (set.length > 0) {
    throw new Error(
      `DEMO_MODE is on but production variables are set: ${set.join(", ")}. Remove them from the demo deployment.`,
    );
  }
}
