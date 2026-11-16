/**
 * Pure per-sequence metrics aggregation. Client-safe: no server-only imports.
 *
 * Semantics mirror the M3 template open rate:
 *   - the sent denominator is distinct sent message ids;
 *   - the open numerator is sent messages with at least one open event
 *     (proxy opens included by the loader);
 *   - reply is counted over distinct enrollments that have a sent message, so
 *     a reply event from another sequence can never inflate it;
 *   - every requested sequence gets a zero shape, and rates are null (not 0)
 *     when their denominator is empty.
 */

import type { SequenceMetrics } from "./types";

/** The message slice the aggregator needs; `sequence_id` comes from the loader. */
export interface SequenceMetricMessage {
  id: string;
  enrollment_id: string;
  sequence_id: string;
}

export interface ComputeSequenceMetricsInput {
  sequenceIds: readonly string[];
  sentMessages: readonly SequenceMetricMessage[];
  openMessageIds: ReadonlySet<string>;
  replyEnrollmentIds: ReadonlySet<string>;
  /** `status = 'scheduled'` count per sequence. Missing ids default to 0. */
  scheduledCountBySequence:
    | ReadonlyMap<string, number>
    | Readonly<Record<string, number>>;
}

function scheduledFor(
  source: ComputeSequenceMetricsInput["scheduledCountBySequence"],
  sequenceId: string,
): number {
  if (source instanceof Map) return source.get(sequenceId) ?? 0;
  return (source as Readonly<Record<string, number>>)[sequenceId] ?? 0;
}

/**
 * Computes metrics for every requested sequence id. Ids are deduped, and
 * messages for sequences outside the request are ignored.
 */
export function computeSequenceMetrics(
  input: ComputeSequenceMetricsInput,
): Map<string, SequenceMetrics> {
  const requested = [...new Set(input.sequenceIds)];
  const requestedSet = new Set(requested);

  const sentBySequence = new Map<string, Set<string>>();
  const enrollmentsBySequence = new Map<string, Set<string>>();
  for (const sequenceId of requested) {
    sentBySequence.set(sequenceId, new Set<string>());
    enrollmentsBySequence.set(sequenceId, new Set<string>());
  }

  for (const message of input.sentMessages) {
    if (!requestedSet.has(message.sequence_id)) continue;
    sentBySequence.get(message.sequence_id)?.add(message.id);
    enrollmentsBySequence.get(message.sequence_id)?.add(message.enrollment_id);
  }

  const metrics = new Map<string, SequenceMetrics>();
  for (const sequenceId of requested) {
    const sentIds = sentBySequence.get(sequenceId) ?? new Set<string>();
    const enrollmentIds =
      enrollmentsBySequence.get(sequenceId) ?? new Set<string>();

    let opened = 0;
    for (const messageId of sentIds) {
      if (input.openMessageIds.has(messageId)) opened += 1;
    }

    let replied = 0;
    for (const enrollmentId of enrollmentIds) {
      if (input.replyEnrollmentIds.has(enrollmentId)) replied += 1;
    }

    const sent = sentIds.size;
    const sentEnrollments = enrollmentIds.size;

    metrics.set(sequenceId, {
      scheduled: scheduledFor(input.scheduledCountBySequence, sequenceId),
      sent,
      opened,
      open_rate: sent === 0 ? null : opened / sent,
      sent_enrollments: sentEnrollments,
      replied_enrollments: replied,
      reply_rate: sentEnrollments === 0 ? null : replied / sentEnrollments,
    });
  }

  return metrics;
}
