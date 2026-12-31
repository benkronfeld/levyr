import "server-only";

import { z } from "zod";

import type { Check, CheckContext, CheckOutcome } from "../types";

/**
 * The public demo, probed from production over HTTP (M21). Nothing is sent,
 * charged or written: every POST is one the demo rejects before doing anything.
 */

/** Per request; the runner gives a whole check 10 s. */
const REQUEST_TIMEOUT_MS = 8_000;

const healthSchema = z.object({
  demoMode: z.boolean(),
  noGmailKey: z.boolean(),
  noProductionEnv: z.boolean(),
  fixtures: z.boolean(),
  store: z.boolean(),
  spendBelowCap: z.boolean(),
});

type DemoHealth = z.infer<typeof healthSchema>;

/** Routes that must never run on the demo (`demoProxy` in proxy.ts). */
const REFUSED = [
  { name: "cron tick", method: "POST", path: "/api/cron/tick" },
  { name: "cron poll", method: "POST", path: "/api/cron/poll" },
  { name: "pixel", method: "GET", path: "/api/t/o/health-check" },
  { name: "send", method: "POST", path: "/api/spike/send" },
  {
    name: "reply",
    method: "POST",
    path: "/api/inbox/threads/health-check/reply",
  },
  { name: "mailboxes", method: "GET", path: "/api/mailboxes" },
  { name: "mailbox connect", method: "GET", path: "/api/mailboxes/connect" },
] as const;

const pass = (detail: string): CheckOutcome => ({ status: "pass", detail });
const fail = (detail: string): CheckOutcome => ({ status: "fail", detail });

function request(
  context: CheckContext,
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return fetch(`${context.demoOrigin}${path}`, {
    ...init,
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
}

/** The `error` code of a JSON refusal, or null. */
async function errorCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: unknown } | null;
    return typeof body?.error === "string" ? body.error : null;
  } catch {
    return null;
  }
}

function demoCheck(
  key: string,
  label: string,
  probe: (context: CheckContext) => Promise<CheckOutcome>,
): Check {
  return {
    key,
    target: "demo",
    label,
    async run(context) {
      try {
        return await probe(context);
      } catch {
        // The cause is dropped: it can echo an address.
        return fail("The demo did not answer.");
      }
    },
  };
}

/** A check that reads the demo's own health response. */
function healthCheck(
  key: string,
  label: string,
  judge: (health: DemoHealth) => CheckOutcome,
): Check {
  return demoCheck(key, label, async (context) => {
    const response = await request(context, "/api/demo/health");
    if (response.status !== 200) {
      return fail(`The demo health route answered HTTP ${response.status}.`);
    }
    const parsed = healthSchema.safeParse(await response.json());
    return parsed.success
      ? judge(parsed.data)
      : fail("The demo health response was not understood.");
  });
}

function hasNoindex(header: string | null, html: string): boolean {
  if (/noindex/i.test(header ?? "")) return true;
  return (html.match(/<meta\b[^>]*>/gi) ?? []).some(
    (tag) => /name=["']robots["']/i.test(tag) && /noindex/i.test(tag),
  );
}

export const demoChecks: Check[] = [
  demoCheck("demo_reachable", "Demo is reachable", async (context) => {
    const response = await request(context, "/dashboard");
    return response.status === 200
      ? pass("The demo dashboard answered.")
      : fail(`The demo dashboard answered HTTP ${response.status}.`);
  }),

  demoCheck("demo_noindex", "Demo is not indexed", async (context) => {
    const response = await request(context, "/dashboard");
    if (response.status !== 200) {
      return fail(`The demo dashboard answered HTTP ${response.status}.`);
    }
    return hasNoindex(
      response.headers.get("x-robots-tag"),
      await response.text(),
    )
      ? pass("The demo asks not to be indexed.")
      : fail("The demo dashboard has no noindex header or meta tag.");
  }),

  healthCheck("demo_fixtures", "Demo sample data loads", (health) =>
    health.fixtures
      ? pass("The sample data loads.")
      : fail("The sample data did not load."),
  ),

  // An empty body fails validation before any credit is held or model called.
  demoCheck("demo_chat", "Demo chat route answers", async (context) => {
    const response = await request(context, "/api/demo/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    return response.status === 400 &&
      (await errorCode(response)) === "invalid_request"
      ? pass("The chat route rejected an empty request.")
      : fail(`The chat route answered HTTP ${response.status}.`);
  }),

  healthCheck("demo_isolation", "Demo has no production access", (health) => {
    const problems = [
      health.demoMode ? null : "demo mode is off",
      health.noGmailKey ? null : "a Gmail key is set",
      health.noProductionEnv ? null : "a production variable is set",
    ].filter((problem) => problem !== null);
    return problems.length === 0
      ? pass("Demo mode is on with no Gmail key or production variable.")
      : fail(`Demo isolation: ${problems.join(", ")}.`);
  }),

  demoCheck(
    "demo_refused_routes",
    "Demo refuses sending, cron, pixel and mailboxes",
    async (context) => {
      const open = await Promise.all(
        REFUSED.map(async ({ name, method, path }) => {
          const response = await request(context, path, { method });
          // The proxy's own refusal, not just any authentication failure.
          const refused =
            response.status === 403 &&
            (await errorCode(response)) === "demo_unavailable";
          return refused ? null : `${name} (HTTP ${response.status})`;
        }),
      );
      const reached = open.filter((name) => name !== null);
      return reached.length === 0
        ? pass(`All ${REFUSED.length} routes were refused.`)
        : fail(`Not refused by the demo: ${reached.join(", ")}.`.slice(0, 300));
    },
  ),

  healthCheck("demo_store", "Demo spend store is reachable", (health) =>
    health.store
      ? pass("The invite and spend store answered.")
      : fail("The demo could not read its invite and spend store."),
  ),

  healthCheck("demo_spend", "Demo spend is below its cap", (health) => {
    if (!health.store) return fail("Demo spend could not be read.");
    return health.spendBelowCap
      ? pass("Spend is below the global cap.")
      : fail("Demo spend has reached the global cap.");
  }),
];
