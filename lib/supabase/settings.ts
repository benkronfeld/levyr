import "server-only";

import type { SettingsUpdateInput } from "@/lib/settings/schema";
import { supabaseAdmin } from "@/lib/supabase/admin";

const SETTINGS_COLUMNS =
  "id,default_daily_cap,timezone,min_gap_seconds,max_gap_seconds," +
  "default_window_days,default_window_start,default_window_end";

export interface SettingsRow {
  id: number;
  default_daily_cap: number;
  timezone: string;
  min_gap_seconds: number;
  max_gap_seconds: number;
  /** ISO weekdays (1-7) for a new sequence's send window. */
  default_window_days: number[];
  /** Postgres `time`, e.g. "09:00:00". */
  default_window_start: string;
  /** Postgres `time`, e.g. "17:00:00". */
  default_window_end: string;
}

function repositoryError(operation: string, message: string): Error {
  return new Error(`${operation} failed: ${message}`);
}

/**
 * The single settings row (id = 1). The initial migration seeds it and the
 * table constrains the id, so a missing row is an integrity error, not a
 * normal empty state.
 */
export async function getSettings(): Promise<SettingsRow> {
  const { data, error } = await supabaseAdmin()
    .from("settings")
    .select(SETTINGS_COLUMNS)
    .eq("id", 1)
    .maybeSingle();

  if (error) throw repositoryError("getSettings", error.message);
  if (data === null) {
    throw repositoryError("getSettings", "the settings row is missing");
  }
  return data as unknown as SettingsRow;
}

/** Applies a validated patch to the single settings row. */
export async function updateSettings(
  patch: SettingsUpdateInput,
): Promise<SettingsRow> {
  const update: Partial<
    Pick<
      SettingsRow,
      | "default_daily_cap"
      | "timezone"
      | "min_gap_seconds"
      | "max_gap_seconds"
      | "default_window_days"
      | "default_window_start"
      | "default_window_end"
    >
  > = {};

  if (patch.default_daily_cap !== undefined) {
    update.default_daily_cap = patch.default_daily_cap;
  }
  if (patch.timezone !== undefined) update.timezone = patch.timezone;
  if (patch.min_gap_seconds !== undefined) {
    update.min_gap_seconds = patch.min_gap_seconds;
  }
  if (patch.max_gap_seconds !== undefined) {
    update.max_gap_seconds = patch.max_gap_seconds;
  }
  if (patch.default_window_days !== undefined) {
    update.default_window_days = patch.default_window_days;
  }
  if (patch.default_window_start !== undefined) {
    update.default_window_start = patch.default_window_start;
  }
  if (patch.default_window_end !== undefined) {
    update.default_window_end = patch.default_window_end;
  }

  const { data, error } = await supabaseAdmin()
    .from("settings")
    .update(update)
    .eq("id", 1)
    .select(SETTINGS_COLUMNS)
    .single();

  if (error) throw repositoryError("updateSettings", error.message);
  return data as unknown as SettingsRow;
}
