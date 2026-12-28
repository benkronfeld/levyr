import { readdirSync } from "node:fs";
import { join } from "node:path";

import { NextRequest, type NextFetchEvent } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { proxy } from "../../proxy";

const supabase = vi.hoisted(() => ({ createServerClient: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/ssr", () => supabase);

const METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
const READ = ["GET", "HEAD"];

/** Everything a visitor may reach, as route file patterns. */
const ALLOWED: Record<string, string[]> = {
  "/": READ, // redirected to the dashboard
  "/login": READ, // redirected to the dashboard
  "/demo": READ, // redirected to the dashboard
  "/dashboard": READ,
  "/leads": READ,
  "/leads/companies": READ,
  "/sequences": READ,
  "/sequences/new": READ,
  "/sequences/inbox": READ,
  "/sequences/queue": READ,
  "/sequences/templates": READ,
  "/sequences/templates/new": READ,
  "/sequences/templates/[id]": READ,
  "/sequences/[id]": READ,
  "/sequences/[id]/edit": READ,
  "/sequences/[id]/performance": READ,
  "/sequences/[id]/engagement": READ,
  "/settings": READ,
  "/settings/defaults": READ,
  "/settings/usage": READ,
  "/api/demo/credit": ["GET"],
  "/api/demo/chat": ["POST"],
  "/api/demo/find": ["POST"],
  "/api/demo/company": ["POST"],
  "/api/demo/bio": ["POST"],
  "/api/demo/summary": ["POST"],
};

/** Route patterns of every `page` and `route` file under `app/`. */
function appRoutes(dir = "app", segments: string[] = []): string[] {
  return readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap(
    (entry) => {
      if (entry.isDirectory()) {
        const grouped = entry.name.startsWith("(");
        return appRoutes(
          `${dir}/${entry.name}`,
          grouped ? segments : [...segments, entry.name],
        );
      }
      return /^(page|route)\.(ts|tsx)$/.test(entry.name)
        ? [`/${segments.join("/")}`]
        : [];
    },
  );
}

const sample = (pattern: string, value: string) =>
  pattern.replace(/\[[^\]]+\]/g, value);

async function send(path: string, method = "GET") {
  const request = new NextRequest(`https://demo.example.com${path}`, {
    method,
  });
  const response = await proxy(request, {} as NextFetchEvent);
  return {
    status: response.status,
    passed: response.headers.get("x-middleware-next") === "1",
    location: response.headers.get("location"),
    response,
  };
}

describe("proxy in demo mode", () => {
  beforeEach(() => {
    vi.stubEnv("DEMO_MODE", "1");
    supabase.createServerClient.mockClear();
  });
  afterEach(() => {
    expect(supabase.createServerClient).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  const routes = [...new Set([...appRoutes(), ...Object.keys(ALLOWED)])];

  it("finds the app's routes", () => {
    expect(routes).toContain("/api/cron/tick");
    expect(routes).toContain("/sequences/[id]/engagement");
  });

  // "x.png" is an id the first matcher entry would skip.
  it.each(routes)("allows only what is listed for %s", async (route) => {
    for (const id of ["lead-1", "x.png"]) {
      const path = sample(route, id);
      // Static-looking page paths never reach the proxy, except these.
      if (id === "x.png" && !/^\/(api|u)\//.test(path)) continue;
      for (const method of METHODS) {
        const { status, passed, location } = await send(path, method);
        const label = `${method} ${path}`;
        if (ALLOWED[route]?.includes(method)) {
          expect(passed || location?.endsWith("/dashboard"), label).toBe(true);
        } else {
          expect(passed, label).toBe(false);
          expect(location, label).toBeNull();
          expect(status, label).toBe(path.startsWith("/api/") ? 403 : 404);
        }
      }
    }
  });

  it("answers a refused API with demo_unavailable", async () => {
    const { response } = await send("/api/leads");
    expect(await response.json()).toEqual({ error: "demo_unavailable" });
  });

  it("refuses paths that no route file has", async () => {
    for (const path of ["/spike/x", "/api", "/api/demo", "/demo/other"]) {
      expect((await send(path)).passed, path).toBe(false);
    }
  });

  it("opens the demo without any sign-in or link", async () => {
    expect((await send("/demo")).location).toBe(
      "https://demo.example.com/dashboard",
    );
    expect((await send("/dashboard")).passed).toBe(true);
  });
});

describe("proxy outside demo mode", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("serves old opt-out links without sign-in", async () => {
    vi.stubEnv("DEMO_MODE", "");
    supabase.createServerClient.mockClear();
    const { passed, location } = await send("/u/some-token");
    expect(passed).toBe(true);
    expect(location).toBeNull();
    expect(supabase.createServerClient).not.toHaveBeenCalled();
  });

  it("passes on the paths only the demo matcher adds", async () => {
    vi.stubEnv("DEMO_MODE", "");
    supabase.createServerClient.mockClear();
    const { passed } = await send("/api/leads/x.png", "DELETE");
    expect(passed).toBe(true);
    expect(supabase.createServerClient).not.toHaveBeenCalled();
  });
});
