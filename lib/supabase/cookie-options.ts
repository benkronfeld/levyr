/**
 * Shared cookie settings for the SSR Supabase server clients.
 *
 * M1 has no browser-side Supabase client: sign-in, sign-out, and session
 * refresh all run on the server, so the auth cookies can be httpOnly. If a
 * browser client is added later (for example realtime in M6), revisit this —
 * a browser client cannot read httpOnly cookies.
 *
 * This module is intentionally free of `server-only` so `proxy.ts` can import
 * it alongside the server client.
 */
export const supabaseCookieOptions = {
  path: "/",
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  httpOnly: true,
  maxAge: 60 * 60 * 24 * 400,
};
