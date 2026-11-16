/**
 * Presentation helpers for sequence performance. Client-safe.
 */

import type { SequenceMetrics } from "./types";

/** "—" for a null/unknown rate, otherwise a rounded percentage ("43%"). */
export function formatRate(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return "—";
  return `${Math.round(rate * 100)}%`;
}

export interface FormattedPerformance {
  scheduled: string;
  sent: string;
  open: string;
  reply: string;
}

/** The four performance strings the table and detail page render. */
export function formatPerformance(
  metrics: SequenceMetrics,
): FormattedPerformance {
  return {
    scheduled: String(metrics.scheduled),
    sent: String(metrics.sent),
    open: formatRate(metrics.open_rate),
    reply: formatRate(metrics.reply_rate),
  };
}
