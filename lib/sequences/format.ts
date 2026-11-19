/**
 * Presentation helpers for sequence performance. Client-safe.
 */

import type { SequenceMetrics } from "./types";

/** "—" for a null/unknown rate, otherwise a rounded percentage ("43%"). */
export function formatRate(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return "—";
  return `${Math.round(rate * 100)}%`;
}

/**
 * Text tone for a rate (a 0..1 fraction), so performance reads at a glance:
 * red at 0, amber under half, Gatherer blue under 100%, green at 100%. A
 * missing rate stays neutral gray. Counts (sends, enrollments) are never
 * colored.
 */
export function rateToneClass(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) return "text-gray-700";
  if (rate <= 0) return "text-red-600";
  if (rate < 0.5) return "text-amber-600";
  if (rate < 1) return "text-brand-hover";
  return "text-emerald-600";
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
