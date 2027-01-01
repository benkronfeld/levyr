import "server-only";

import { DEMO_URL, toDemoUrl } from "@/lib/landing/demo-url";

const cache = new Map<string, string>();

/**
 * Reads a required environment variable lazily. Parsing happens per call (and is
 * cached only after success) so `next build` never needs production secrets.
 */
export function requireEnv(name: string): string {
  const cached = cache.get(name);
  if (cached !== undefined) return cached;

  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  cache.set(name, value);
  return value;
}

/**
 * Reads an optional environment variable lazily. Returns null when unset or
 * blank; caches only a successful value.
 */
export function optionalEnv(name: string): string | null {
  const cached = cache.get(name);
  if (cached !== undefined) return cached;

  const value = process.env[name];
  if (value === undefined || value.trim() === "") return null;

  const trimmed = value.trim();
  cache.set(name, trimmed);
  return trimmed;
}

/**
 * Base URL for open-tracking pixels, without a trailing
 * slash. Null until PIXEL_BASE_URL is configured; callers omit the pixel then.
 */
export function pixelBaseUrl(): string | null {
  const value = optionalEnv("PIXEL_BASE_URL");
  if (value === null) return null;
  return value.replace(/\/+$/, "");
}

export const env = {
  supabaseUrl: () => requireEnv("NEXT_PUBLIC_SUPABASE_URL"),
  supabaseAnonKey: () => requireEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
  supabaseServiceRoleKey: () => requireEnv("SUPABASE_SERVICE_ROLE_KEY"),
  ownerEmail: () => requireEnv("OWNER_EMAIL"),
  googleClientId: () => requireEnv("GOOGLE_CLIENT_ID"),
  googleClientSecret: () => requireEnv("GOOGLE_CLIENT_SECRET"),
  googleRedirectUri: () => requireEnv("GOOGLE_REDIRECT_URI"),
  tokenEncryptionKey: () => requireEnv("TOKEN_ENCRYPTION_KEY"),
  cronSecret: () => requireEnv("CRON_SECRET"),
  // The demo may carry its own finder key; else it uses the one set for it
  // under the app's name.
  wondevApiKey: () =>
    (process.env.DEMO_MODE === "1"
      ? optionalEnv("DEMO_WONDEV_API_KEY")
      : null) ?? optionalEnv("WONDEV_API_KEY"),
  hunterApiKey: () => requireEnv("HUNTER_API_KEY"),
  // The demo has its own key and never the production one (lib/demo/mode.ts).
  tavilyApiKey: () =>
    optionalEnv(
      process.env.DEMO_MODE === "1" ? "DEMO_TAVILY_API_KEY" : "TAVILY_API_KEY",
    ),
  deepseekApiKey: () => requireEnv("DEEPSEEK_API_KEY"),
  deepseekModel: () => requireEnv("DEEPSEEK_MODEL"),
  mcpIssuerUrl: () => optionalEnv("MCP_ISSUER_URL"),
  mcpSigningKey: () => optionalEnv("MCP_TOKEN_SIGNING_KEY"),
  // Where the two-day checks probe the demo (M21).
  demoUrl: () => toDemoUrl(optionalEnv("DEMO_URL") ?? undefined) ?? DEMO_URL,
  pixelBaseUrl,
  isProduction: () => process.env.NODE_ENV === "production",
} as const;
