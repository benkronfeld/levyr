import { createServerClient } from "@supabase/ssr";
import {
  NextResponse,
  type NextFetchEvent,
  type NextRequest,
} from "next/server";

import { isOwnerEmail } from "@/lib/auth/owner";
import { isSessionExpired } from "@/lib/auth/session";
import { isDemo } from "@/lib/demo/mode";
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
const PUBLIC_API_EXACT = new Set([
  "/api/mailboxes/callback",
  // MCP (M18): a bearer token or the OAuth protocol itself, never the session.
  // The consent decision (/api/oauth/consent) is deliberately not listed.
  "/api/mcp",
  "/api/oauth/register",
  "/api/oauth/authorize",
  "/api/oauth/token",
  "/api/oauth/revoke",
]);
const PUBLIC_API_PREFIXES = ["/api/cron", "/api/t/o"];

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

/** Old opt-out links in delivered mail; a static page with no session. */
function isOptOutPath(pathname: string): boolean {
  return pathname.startsWith("/u/");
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

// Public demo (M13): deny by default. Only what is listed here is reachable.
const DEMO_APP_PAGES = [
  /^\/(?:dashboard|leads|leads\/companies)$/,
  // Also covers /sequences/new, inbox and templates.
  /^\/sequences(?:\/[^/]+(?:\/(?:edit|engagement))?)?$/,
  /^\/sequences\/templates\/[^/]+$/,
];
const DEMO_API = new Map([
  ["/api/demo/credit", "GET"],
  // Booleans only, probed by production's two-day checks (M21).
  ["/api/demo/health", "GET"],
  ["/api/demo/chat", "POST"],
  ["/api/demo/find", "POST"],
  ["/api/demo/company", "POST"],
  ["/api/demo/email", "POST"],
  ["/api/demo/summary", "POST"],
  ["/api/demo/location", "POST"],
]);

/** Paths the first matcher entry skips; see `config` below. */
const STATIC_PATH =
  /\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|txt|xml|woff|woff2|ttf|otf)$/i;

/** `app/manifest.ts` (M22). Browsers fetch it without cookies. */
const MANIFEST_PATH = "/manifest.webmanifest";

function demoRedirect(request: NextRequest, path: string): NextResponse {
  const redirect = NextResponse.redirect(new URL(path, request.url), 307);
  redirect.headers.set("cache-control", "no-store");
  return redirect;
}

function demoRefusal(status: number, error: string): NextResponse {
  return NextResponse.json(
    { error },
    { status, headers: { "cache-control": "no-store" } },
  );
}

/** Never touches Supabase: the demo has no access to production. */
function demoProxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  const { method } = request;
  const isRead = method === "GET" || method === "HEAD";

  if (isApiPath(pathname)) {
    if (DEMO_API.get(pathname) !== method) {
      return demoRefusal(403, "demo_unavailable");
    }
    return NextResponse.next();
  }

  // Non-GET page requests are Server Actions, which write to production.
  if (isRead) {
    if (["/", "/login", "/demo"].includes(pathname)) {
      // The demo has no sign-in: its front doors open the dashboard.
      return demoRedirect(request, "/dashboard");
    }
    if (
      pathname === MANIFEST_PATH ||
      DEMO_APP_PAGES.some((page) => page.test(pathname))
    ) {
      return NextResponse.next();
    }
  }

  return new NextResponse("Not found", {
    status: 404,
    headers: { "cache-control": "no-store" },
  });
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

  if (isDemo()) return demoProxy(request);

  // Only the demo needs the extra matcher entries; production passes these on.
  if (STATIC_PATH.test(pathname)) return NextResponse.next();

  if (
    isPublicApiPath(pathname) ||
    isOptOutPath(pathname) ||
    pathname === MANIFEST_PATH ||
    pathname.startsWith("/.well-known/")
  ) {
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
    if (error === null && data.user !== null) {
      // Read only the access token; `getUser()` above already validated it.
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData.session?.access_token;

      if (!isSessionExpired(accessToken, Date.now())) {
        email = data.user.email ?? null;
      } else if (!isPublicPage(pathname) || request.method === "GET") {
        // Older than 12 hours: `email` stays null, so access is denied even if
        // this fails. `signOut` rebuilds `response` through `setAll` with the
        // cookie removals. A sign-in POST is skipped because these removals
        // would override the new cookies set by the Server Action.
        await supabase.auth.signOut({ scope: "local" });
      }
    }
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
    // For the demo: an id ending in ".png" must not slip past its allowlist.
    "/api/:path*",
    "/u/:path*",
    { source: "/:path*", has: [{ type: "header", key: "next-action" }] },
  ],
};
