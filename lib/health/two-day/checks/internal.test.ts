import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/health/invariants", () => ({ findInvariants: vi.fn() }));
vi.mock("@/lib/health/report", () => ({ loadHealthReport: vi.fn() }));
vi.mock("@/lib/supabase/api-usage", () => ({ getUsageSummary: vi.fn() }));
vi.mock("@/lib/supabase/app-errors", () => ({ listUnresolvedErrors: vi.fn() }));
vi.mock("@/lib/supabase/cron-runs", () => ({ getLatestRun: vi.fn() }));
vi.mock("@/lib/supabase/health", () => ({
  loadHealthData: vi.fn(),
  loadResolvedErrorKeys: vi.fn(),
}));
vi.mock("@/lib/supabase/health-facts", () => ({
  getSchemaFacts: vi.fn(),
  listStorageBuckets: vi.fn(),
}));
vi.mock("@/lib/supabase/settings", () => ({ getSettings: vi.fn() }));
vi.mock("@/lib/supabase/wondev-budget", () => ({ getWondevBudget: vi.fn() }));
vi.mock("@/lib/usage/month-service", () => ({ getMonthUsageBar: vi.fn() }));

import { findInvariants } from "@/lib/health/invariants";
import { loadHealthReport } from "@/lib/health/report";
import { getUsageSummary } from "@/lib/supabase/api-usage";
import { listUnresolvedErrors } from "@/lib/supabase/app-errors";
import { getLatestRun } from "@/lib/supabase/cron-runs";
import { loadResolvedErrorKeys } from "@/lib/supabase/health";
import { getSchemaFacts, listStorageBuckets } from "@/lib/supabase/health-facts";
import { getSettings } from "@/lib/supabase/settings";
import { getWondevBudget } from "@/lib/supabase/wondev-budget";
import { getMonthUsageBar } from "@/lib/usage/month-service";

import { internalChecks } from "./internal";
import { MIGRATION_VERSIONS } from "./migrations-manifest";

const NOW = new Date("2026-12-30T12:00:00Z");

function run(key: string, lastRunAt: string | null = null) {
  const found = internalChecks.find((check) => check.key === key);
  if (!found) throw new Error(`no check ${key}`);
  return found.run({
    now: NOW,
    appOrigin: "https://app.test",
    demoOrigin: "https://demo.test",
    lastRunAt,
  });
}

const facts = (over: Record<string, string[]> = {}) =>
  vi.mocked(getSchemaFacts).mockResolvedValue({
    migrations: [...MIGRATION_VERSIONS],
    tablesWithoutRls: [],
    writeGrants: [],
    ...over,
  });

const queue = (over: Record<string, number> = {}) =>
  vi.mocked(loadHealthReport).mockResolvedValue({
    queue: {
      dueNow: 0,
      overdue: 0,
      stuckSending: 0,
      afterSendPending: 0,
      failed: 0,
      ...over,
    },
  } as never);

const success = (minutesAgo: number) =>
  vi.mocked(getLatestRun).mockImplementation(async (_job, result) =>
    result === "ok"
      ? ({
          finishedAt: new Date(
            NOW.getTime() - minutesAgo * 60_000,
          ).toISOString(),
        } as never)
      : null,
  );

const findings = (...codes: string[]) =>
  vi
    .mocked(findInvariants)
    .mockReturnValue(
      codes.map((code, index) => ({ code, recordId: `r${index}` })) as never,
    );

const spent = (costUsd: number) =>
  vi
    .mocked(getUsageSummary)
    .mockResolvedValue([
      { bucket: "2026-12-01", provider: "wondev", costUsd } as never,
    ]);

const bar = (used: number, source: "balance" | "budget" | "none") =>
  vi.mocked(getMonthUsageBar).mockResolvedValue({ used, source } as never);

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getSettings).mockResolvedValue({ timezone: "UTC" } as never);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("internalChecks", () => {
  it("has valid, unique app keys", () => {
    const keys = internalChecks.map((check) => check.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const check of internalChecks) {
      expect(check.key).toMatch(/^[a-z0-9_]{1,40}$/);
      expect(check.target).toBe("app");
    }
  });

  it.each(["tick", "poll"])("grades the %s heartbeat by age", async (job) => {
    success(1);
    expect((await run(`${job}_heartbeat`)).status).toBe("pass");
    success(job === "tick" ? 7 : 20);
    expect((await run(`${job}_heartbeat`)).status).toBe("warn");
    success(60);
    expect((await run(`${job}_heartbeat`)).status).toBe("fail");
    vi.mocked(getLatestRun).mockResolvedValue(null);
    expect(await run(`${job}_heartbeat`)).toEqual({
      status: "fail",
      detail: "Has never run.",
    });
  });

  it("counts invariant findings by code", async () => {
    findings();
    expect((await run("invariants")).status).toBe("pass");
    findings("overdue", "overdue", "stuck_sending");
    expect(await run("invariants")).toEqual({
      status: "fail",
      detail: "overdue: 2, stuck_sending: 1",
    });
  });

  it("leaves out a dismissed duplicate send", async () => {
    findings("duplicate_send");
    vi.mocked(loadResolvedErrorKeys).mockResolvedValue(
      new Set(["invariant:duplicate_send:r0"]),
    );
    expect((await run("invariants")).status).toBe("pass");
  });

  it("grades the queue", async () => {
    queue({ dueNow: 4 });
    expect((await run("queue")).status).toBe("pass");
    queue({ failed: 1 });
    expect((await run("queue")).status).toBe("warn");
    queue({ afterSendPending: 1 });
    expect((await run("queue")).status).toBe("warn");
    queue({ overdue: 1 });
    expect((await run("queue")).status).toBe("fail");
    queue({ stuckSending: 1 });
    expect((await run("queue")).status).toBe("fail");
  });

  it("counts unresolved and new errors, but not its own", async () => {
    vi.mocked(listUnresolvedErrors).mockResolvedValue([
      { scope: "healthcheck", firstSeenAt: "2026-12-30T00:00:00Z" },
    ] as never);
    expect((await run("errors")).status).toBe("pass");

    vi.mocked(listUnresolvedErrors).mockResolvedValue([
      { scope: "tick", firstSeenAt: "2026-12-20T00:00:00Z" },
      { scope: "send", firstSeenAt: "2026-12-29T00:00:00Z" },
      { scope: "healthcheck", firstSeenAt: "2026-12-29T00:00:00Z" },
    ] as never);
    expect(await run("errors", "2026-12-28T00:00:00Z")).toEqual({
      status: "warn",
      detail: "Unresolved: 2, new since last run: 1.",
    });
  });

  it("compares applied migrations with the manifest", async () => {
    facts();
    expect((await run("migrations")).status).toBe("pass");
    facts({ migrations: MIGRATION_VERSIONS.slice(1) });
    expect((await run("migrations")).status).toBe("fail");
    facts({ migrations: [...MIGRATION_VERSIONS, "20990101000000"] });
    expect(await run("migrations")).toEqual({
      status: "warn",
      detail: "Not in this build: 20990101000000.",
    });
  });

  it("keeps a long detail within the column limit", async () => {
    facts({ migrations: [] });
    expect((await run("migrations")).detail.length).toBeLessThanOrEqual(300);
  });

  it("fails a table without row level security", async () => {
    facts();
    expect((await run("row_level_security")).status).toBe("pass");
    facts({ tablesWithoutRls: ["leads"] });
    expect(await run("row_level_security")).toEqual({
      status: "fail",
      detail: "Off for: leads.",
    });
  });

  it("fails a client write grant", async () => {
    facts();
    expect((await run("write_grants")).status).toBe("pass");
    facts({ writeGrants: ["anon:leads"] });
    expect((await run("write_grants")).status).toBe("fail");
  });

  it("fails a missing or wrongly public bucket", async () => {
    vi.mocked(listStorageBuckets).mockResolvedValue([
      { id: "email-attachments", public: true },
      { id: "profile-documents", public: false },
      { id: "profile-photos", public: false },
    ]);
    expect((await run("storage_buckets")).status).toBe("pass");
    vi.mocked(listStorageBuckets).mockResolvedValue([
      { id: "profile-documents", public: true },
      { id: "profile-photos", public: false },
    ]);
    expect(await run("storage_buckets")).toEqual({
      status: "fail",
      detail: "email-attachments is missing, profile-documents is public.",
    });
  });

  it("names missing variables and never prints values", async () => {
    const names = [
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
      "OWNER_EMAIL",
      "GOOGLE_CLIENT_ID",
      "GOOGLE_CLIENT_SECRET",
      "GOOGLE_REDIRECT_URI",
      "TOKEN_ENCRYPTION_KEY",
      "CRON_SECRET",
      "DEEPSEEK_API_KEY",
      "DEEPSEEK_MODEL",
      "PIXEL_BASE_URL",
      "WONDEV_API_KEY",
      "TAVILY_API_KEY",
      "MCP_ISSUER_URL",
      "MCP_TOKEN_SIGNING_KEY",
    ];
    for (const name of names) vi.stubEnv(name, "secret-value");
    expect((await run("env_vars")).status).toBe("pass");

    vi.stubEnv("MCP_ISSUER_URL", "");
    expect(await run("env_vars")).toEqual({
      status: "warn",
      detail: "Missing: MCP_ISSUER_URL.",
    });

    vi.stubEnv("CRON_SECRET", " ");
    const result = await run("env_vars");
    expect(result.status).toBe("fail");
    expect(result.detail).toContain("CRON_SECRET");
    expect(result.detail).not.toContain("secret-value");

    vi.stubEnv("DEEPSEEK_API_KEY", "");
    const withoutAi = await run("env_vars");
    expect(withoutAi.detail).toContain("AI connection failed.");
    expect(withoutAi.detail).not.toMatch(/deepseek/i);
  });

  it("warns when total spend reaches 80% of the budget", async () => {
    spent(10);
    expect((await run("spend")).status).toBe("pass");
    spent(39.2);
    expect((await run("spend")).status).toBe("warn");
  });

  it("passes won.dev spend without a budget", async () => {
    vi.mocked(getWondevBudget).mockResolvedValue(null);
    expect(await run("wondev_spend")).toEqual({
      status: "pass",
      detail: "No budget set.",
    });
  });

  it("warns when won.dev spend reaches 80% of its budget", async () => {
    vi.mocked(getWondevBudget).mockResolvedValue(10);
    bar(7.9, "budget");
    expect((await run("wondev_spend")).status).toBe("pass");
    bar(8, "budget");
    expect((await run("wondev_spend")).status).toBe("warn");
  });

  it("warns when the won.dev bar has no source", async () => {
    bar(0, "balance");
    expect((await run("wondev_source")).status).toBe("pass");
    bar(0, "none");
    expect((await run("wondev_source")).status).toBe("warn");
  });
});
