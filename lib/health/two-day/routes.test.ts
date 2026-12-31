import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/current-user", () => ({ getOwner: vi.fn() }));
vi.mock("@/lib/env", () => ({ env: { cronSecret: () => "s3cret" } }));
vi.mock("@/lib/health/two-day/run", () => ({
  runTwoDayChecks: vi.fn(),
  loadTwoDayReport: vi.fn(),
}));
vi.mock("@/lib/supabase/health-checks", () => ({ getLastRunAt: vi.fn() }));

import { POST as cron } from "@/app/api/cron/healthcheck/route";
import { GET as read } from "@/app/api/health/checks/route";
import { POST as runNow } from "@/app/api/health/checks/run/route";
import { getOwner } from "@/lib/auth/current-user";
import { loadTwoDayReport, runTwoDayChecks } from "@/lib/health/two-day/run";
import { getLastRunAt } from "@/lib/supabase/health-checks";

const call = (authorization?: string) =>
  cron(
    new Request("https://app.example/api/cron/healthcheck", {
      method: "POST",
      headers: authorization ? { authorization } : {},
    }),
  );

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.mocked(getOwner).mockResolvedValue(null);
  vi.mocked(runTwoDayChecks).mockResolvedValue([]);
});

describe("POST /api/cron/healthcheck", () => {
  it.each([undefined, "Bearer wrong"])("refuses %s", async (header) => {
    expect((await call(header)).status).toBe(401);
    expect(getLastRunAt).not.toHaveBeenCalled();
    expect(runTwoDayChecks).not.toHaveBeenCalled();
  });

  it("runs when due, judged by the last scheduled run", async () => {
    vi.mocked(getLastRunAt).mockResolvedValue(null);
    const response = await call("Bearer s3cret");
    expect(await response.json()).toMatchObject({ skipped: false });
    expect(getLastRunAt).toHaveBeenCalledWith("scheduled");
    expect(runTwoDayChecks).toHaveBeenCalledWith("scheduled", expect.any(Date));
  });

  it("skips within 47 hours", async () => {
    vi.mocked(getLastRunAt).mockResolvedValue(new Date().toISOString());
    const response = await call("Bearer s3cret");
    expect(await response.json()).toEqual({ ok: true, skipped: true });
    expect(runTwoDayChecks).not.toHaveBeenCalled();
  });

  it("answers 500 with a fixed code", async () => {
    vi.mocked(getLastRunAt).mockRejectedValue(new Error("secret"));
    const response = await call("Bearer s3cret");
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "internal_error" });
  });
});

describe("owner routes", () => {
  it("refuse without an owner session", async () => {
    expect((await read()).status).toBe(401);
    expect((await runNow()).status).toBe(401);
    expect(loadTwoDayReport).not.toHaveBeenCalled();
    expect(runTwoDayChecks).not.toHaveBeenCalled();
  });

  it("run a manual check for the owner", async () => {
    vi.mocked(getOwner).mockResolvedValue({} as never);
    vi.mocked(loadTwoDayReport).mockResolvedValue({
      lastRunAt: null,
      nextDueAt: null,
      results: [],
    });
    expect((await runNow()).status).toBe(200);
    expect(runTwoDayChecks).toHaveBeenCalledWith("manual");
  });
});
