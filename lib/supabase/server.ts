import "server-only";

import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

import { env } from "@/lib/env";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";

export type AuthResponseHeaders = Record<string, string>;

/**
 * Cache headers embedded in @supabase/ssr 0.12.7's first `setAll` call. They
 * must travel on the HTTP response that carries a new auth cookie, otherwise a
 * CDN or reverse proxy could serve one user's session cookie to another.
 *
 * A Server Component or Server Action has no response object it can attach
 * arbitrary headers to, so the headers are stored against the client and a
 * Route Handler that builds its own `Response` can apply them with
 * `applyAuthResponseHeaders`. `proxy.ts`, which has a real response, applies
 * them directly.
 */
const authHeadersByClient = new WeakMap<SupabaseClient, AuthResponseHeaders>();

/**
 * Creates a new Supabase client for this request. Never reuse the returned
 * client across requests: the session is read from request cookies and written
 * back to response cookies.
 */
export async function createServerSupabaseClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies();
  const authHeaders: AuthResponseHeaders = {};

  const client = createServerClient(env.supabaseUrl(), env.supabaseAnonKey(), {
    cookieOptions: supabaseCookieOptions,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet, headers) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Server Components cannot write cookies. The proxy refreshes the
          // session and persists the new cookies on the response instead.
        }

        if (Object.keys(headers).length > 0) {
          Object.assign(authHeaders, headers);
        }
      },
    },
  });

  authHeadersByClient.set(client, authHeaders);
  return client;
}

/** Applies the captured auth cache headers to an outgoing response. */
export function applyAuthResponseHeaders(
  response: { headers: { set(name: string, value: string): void } },
  client: SupabaseClient,
): void {
  const headers = authHeadersByClient.get(client);
  if (headers === undefined) return;

  for (const [name, value] of Object.entries(headers)) {
    response.headers.set(name, value);
  }
}
