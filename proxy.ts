import { createServerClient } from "@supabase/ssr";
import {
  NextResponse,
  type NextFetchEvent,
  type NextRequest,
} from "next/server";

import { isOwnerEmail } from "@/lib/auth/owner";
import { env } from "@/lib/env";
import { supabaseCookieOptions } from "@/lib/supabase/cookie-options";

/**
 * Optimistic auth gate for every non-static route.
 *
 * This is not the security boundary. Route Handlers and Server Actions write
 * with the service-role key (bypassing RLS), so the `(app)` layout and each
 * mutating action must call `getOwner()` / `requireOwner()` themselves.
 */

const PUBLIC_PAGES = new Set(["/login", "/login/"]);

// Endpoints that authenticate with their own mechanism (CRON_SECRET, OAuth
// state, or signed tracking tokens) and must not touch SSR auth cookies.
const PUBLIC_API_EXACT = new Set(["/api/mailboxes/callback"]);
const PUBLIC_API_PREFIXES = ["/api/cron", "/api/t/o", "/u"];

function isPathOrChild(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

function isPublicApiPath(pathname: string): boolean {
  return (
    PUBLIC_API_EXACT.has(pathname) ||
    PUBLIC_API_PREFIXES.some((prefix) => isPathOrChild(pathname, prefix))
  );
}

function isPublicPage(pathname: string): boolean {
  return PUBLIC_PAGES.has(pathname);
}

function isApiPath(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

function configuredOwnerEmail(): string | null {
  try {
    return env.ownerEmail();
  } catch {
    console.error("proxy: OWNER_EMAIL is not configured; denying access.");
    return null;
  }
}

/**
 * Copies session cookies and Supabase's auth cache headers from the response
 * built by the Supabase client onto a redirect or 401. Without this, a token
 * refresh performed during the check would be lost.
 */
function carryAuthState(target: NextResponse, source: NextResponse): NextResponse {
  source.cookies.getAll().forEach((cookie) => {
    target.cookies.set(cookie);
  });

  for (const name of ["cache-control", "expires", "pragma"]) {
    const value = source.headers.get(name);
    if (value !== null) target.headers.set(name, value);
  }

  return target;
}

export async function proxy(request: NextRequest, event: NextFetchEvent) {
  // The proxy never defers work past the response.
  void event;

  const { pathname, search } = request.nextUrl;

  if (isPublicApiPath(pathname)) {
    return NextResponse.next();
  }

  // The landing page at "/" is public and static; it needs no auth check.
  if (pathname === "/") {
    return NextResponse.next();
  }

  let response = NextResponse.next({ request });
  let email: string | null = null;

  try {
    const supabase = createServerClient(env.supabaseUrl(), env.supabaseAnonKey(), {
      cookieOptions: supabaseCookieOptions,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          response = NextResponse.next({ request });

          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });

          for (const [name, value] of Object.entries(headers)) {
            response.headers.set(name, value);
          }
        },
      },
    });

    // getUser() validates the token with the Auth server; never rely on the
    // unverified cookie contents here.
    const { data, error } = await supabase.auth.getUser();
    if (error === null) email = data.user?.email ?? null;
  } catch (error) {
    console.error(
      "proxy: Supabase auth check failed:",
      error instanceof Error ? error.name : "unknown error",
    );
  }

  // The login screen stays reachable, but the check above still refreshed an
  // expired session and wrote the new cookies onto `response`.
  if (isPublicPage(pathname)) {
    response.headers.set("cache-control", "no-store");
    return response;
  }

  if (isOwnerEmail(email, configuredOwnerEmail())) {
    response.headers.set("cache-control", "no-store");
    return response;
  }

  if (isApiPath(pathname)) {
    return carryAuthState(
      NextResponse.json(
        { error: "unauthorized" },
        { status: 401, headers: { "cache-control": "no-store" } },
      ),
      response,
    );
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("next", `${pathname}${search}`);

  // A Server Action is a POST to its page route. A 307 would preserve the POST
  // and hit /login with a non-action body, so redirect non-GET requests with 303.
  const status = request.method === "GET" ? 307 : 303;
  const redirect = NextResponse.redirect(loginUrl, status);
  redirect.headers.set("cache-control", "no-store");
  return carryAuthState(redirect, response);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|xml|woff|woff2|ttf|otf)$).*)",
  ],
};
