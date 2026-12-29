/**
 * Answers the app's own `/api/*` calls from the in-tab store, so the real
 * components work unchanged. `/api/demo/*` goes to the server.
 */

import type { ReportProgress } from "@/lib/progress/stages";
import { PROGRESS_TYPE } from "@/lib/progress/stream";
import { chatRoutes } from "./handlers/chat";
import { networkRoutes } from "./handlers/network";
import { outreachRoutes } from "./handlers/outreach";
import { settingsRoutes } from "./handlers/settings";

export interface DemoRequest {
  url: URL;
  /** Named groups of the route's pattern. */
  params: Record<string, string>;
  /** The parsed JSON body, or the `FormData`, or null. */
  body: unknown;
  signal: AbortSignal | undefined;
  /** The browser's own `fetch`, for `/api/demo/*`. */
  serverFetch: typeof fetch;
  /** The caller asked for the steps as they happen. */
  wantsProgress?: boolean;
  report?: ReportProgress;
}

export interface DemoRoute {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Matched against the whole pathname, e.g. `/^\/api\/leads\/(?<id>[^/]+)$/`. */
  pattern: RegExp;
  handle: (request: DemoRequest) => Response | Promise<Response>;
}

export function demoJson(data: unknown, status = 200): Response {
  return Response.json(data, { status });
}

/** Same shape as `apiError` in `lib/api/responses.ts`. */
export function demoError(
  code: string,
  status: number,
  extra: { message?: string; field_errors?: Record<string, string> } = {},
): Response {
  return demoJson({ error: code, ...extra }, status);
}

function parseBody(body: BodyInit | null | undefined): unknown {
  if (body instanceof FormData) return body;
  if (typeof body !== "string") return null;
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

export async function handleDemoRequest(
  url: URL,
  init: RequestInit | undefined,
  serverFetch: typeof fetch,
): Promise<Response> {
  const method = (init?.method ?? "GET").toUpperCase();
  const routes = [
    ...chatRoutes,
    ...networkRoutes,
    ...outreachRoutes,
    ...settingsRoutes,
  ];

  for (const route of routes) {
    if (route.method !== method) continue;
    const match = route.pattern.exec(url.pathname);
    if (match === null) continue;
    return route.handle({
      url,
      params: { ...match.groups },
      body: parseBody(init?.body),
      signal: init?.signal ?? undefined,
      serverFetch,
      wantsProgress: new Headers(init?.headers)
        .get("accept")
        ?.includes(PROGRESS_TYPE),
    });
  }

  return demoError("demo_unavailable", 403);
}

let installed = false;

/** Call during render, before any component's effect can fetch. */
export function installDemoFetch(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const serverFetch = window.fetch.bind(window);

  window.fetch = (input, init) => {
    // The app only ever calls its API with a path string.
    if (typeof input !== "string") return serverFetch(input, init);
    const url = new URL(input, window.location.origin);
    if (
      url.origin !== window.location.origin ||
      !url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/api/demo/")
    ) {
      return serverFetch(input, init);
    }
    return handleDemoRequest(url, init, serverFetch);
  };
}
