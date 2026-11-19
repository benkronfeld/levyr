import { apiOwnerGate } from "@/lib/api/owner";
import { apiError, fieldErrors, json, parseJson } from "@/lib/api/responses";
import { settingsUpdateSchema } from "@/lib/settings/schema";
import { getSettings, updateSettings } from "@/lib/supabase/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function logFailure(operation: string, error: unknown): void {
  console.error(
    `${operation} failed:`,
    error instanceof Error ? error.name : "unknown_error",
  );
}

/** GET /api/settings */
export async function GET(): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  try {
    const settings = await getSettings();
    return json({ settings });
  } catch (error) {
    logFailure("GET /api/settings", error);
    return apiError("internal_error", 500);
  }
}

/**
 * PATCH /api/settings
 *
 * The patch is merged with the current row before the max-gap >= min-gap check,
 * so a partial patch (for example only raising min_gap_seconds above the
 * stored max) is rejected as a validation error instead of failing the DB
 * check constraint.
 */
export async function PATCH(request: Request): Promise<Response> {
  const gate = await apiOwnerGate();
  if (gate !== null) return gate;

  const body = await parseJson(request);
  if (body === null) {
    return apiError("invalid_request", 400, {
      field_errors: { body: "Send a JSON body." },
    });
  }

  const parsed = settingsUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("invalid_request", 400, {
      field_errors: fieldErrors(parsed.error),
    });
  }

  try {
    const current = await getSettings();
    const merged = settingsUpdateSchema.safeParse({
      default_daily_cap: parsed.data.default_daily_cap ?? current.default_daily_cap,
      timezone: parsed.data.timezone ?? current.timezone,
      min_gap_seconds: parsed.data.min_gap_seconds ?? current.min_gap_seconds,
      max_gap_seconds: parsed.data.max_gap_seconds ?? current.max_gap_seconds,
      default_window_days:
        parsed.data.default_window_days ?? current.default_window_days,
      default_window_start:
        parsed.data.default_window_start ?? current.default_window_start,
      default_window_end:
        parsed.data.default_window_end ?? current.default_window_end,
    });

    if (!merged.success) {
      return apiError("invalid_request", 400, {
        field_errors: fieldErrors(merged.error),
      });
    }

    const settings = await updateSettings(parsed.data);
    return json({ settings });
  } catch (error) {
    logFailure("PATCH /api/settings", error);
    return apiError("internal_error", 500);
  }
}
