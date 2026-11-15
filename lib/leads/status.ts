import type { SendingStatus } from "./types";

/** Enrollment statuses; `not_enrolled` exists only on the derived lead view. */
export type EnrollmentStatus = Exclude<SendingStatus, "not_enrolled">;

/** The slice of an enrollment row needed to derive a lead's sending status. */
export interface EnrollmentRow {
  id: string;
  status: EnrollmentStatus;
  created_at: string;
}

function timestamp(row: EnrollmentRow): number {
  const parsed = Date.parse(row.created_at);
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed;
}

/**
 * The live enrollment for a lead: greatest created_at, tie-broken by the
 * greatest id (matching the newest-first ordering used elsewhere).
 */
export function pickLatestEnrollment(
  rows: readonly EnrollmentRow[],
): EnrollmentRow | null {
  let latest: EnrollmentRow | null = null;

  for (const row of rows) {
    if (latest === null) {
      latest = row;
      continue;
    }

    const rowTime = timestamp(row);
    const latestTime = timestamp(latest);
    if (rowTime > latestTime || (rowTime === latestTime && row.id > latest.id)) {
      latest = row;
    }
  }

  return latest;
}

/** `not_enrolled` when there is no enrollment; otherwise the enrollment status. */
export function deriveSendingStatus(row: EnrollmentRow | null): SendingStatus {
  return row === null ? "not_enrolled" : row.status;
}
