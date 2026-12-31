import { apiError, json } from "@/lib/api/responses";
import { isCronAuthorized } from "@/lib/cron/auth";
import { env } from "@/lib/env";
import { runTwoDayChecks } from "@/lib/health/two-day/run";
import { isDue } from "@/lib/health/two-day/schedule";
import { getLastRunAt } from "@/lib/supabase/health-checks";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/cron/healthcheck — the two-day checks. `pg_cron` calls this daily;
 * it does nothing until 47 hours after the last scheduled run.
 */
export async function POST(request: Request): Promise<Response> {
  if (!isCronAuthorized(request.headers.get("authorization"), env.cronSecret())) {
    return apiError("unauthorized", 401);
  }

  try {
    const now = new Date();
    if (!isDue(await getLastRunAt("scheduled"), now)) {
      return json({ ok: true, skipped: true });
    }
    const results = await runTwoDayChecks("scheduled", now);
    const counts = { pass: 0, warn: 0, fail: 0 };
    for (const result of results) counts[result.status] += 1;
    return json({ ok: true, skipped: false, ...counts });
  } catch (error) {
    console.error(
      "POST /api/cron/healthcheck failed:",
      error instanceof Error ? error.name : "unknown error",
    );
    return apiError("internal_error", 500);
  }
}
