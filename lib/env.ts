import "server-only";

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
  isProduction: () => process.env.NODE_ENV === "production",
} as const;
