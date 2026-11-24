/**
 * Pure audience classification for the sequence wizard. Client-safe: no
 * server-only imports.
 *
 * Precedence, highest first:
 *   1. no usable email address                  -> `blocked` (excluded)
 *   2. suppressed email or exact suppressed domain -> `suppressed` (excluded)
 *   3. lead already active in another sequence   -> `blocked`
 *   4. emailed in the last 30 days               -> `warned` (still selectable)
 *   5. otherwise                                 -> `included`
 *
 * Candidates are deduped by lead id and by email; memberships from every copy
 * are merged so the UI shows one row per person with all selected lists.
 */

import type {
  AudienceBucket,
  AudienceClassification,
  AudienceEntry,
  AudienceLead,
  AudienceReason,
  AudienceSignals,
} from "./types";

const DAY_MS = 86_400_000;

/** Lowercased domain of an address, or null when there is no usable one. */
export function emailDomain(email: string): string | null {
  const trimmed = email.trim().toLowerCase();
  const at = trimmed.lastIndexOf("@");
  if (at === -1) return null;
  const domain = trimmed.slice(at + 1).trim();
  return domain === "" ? null : domain;
}

/**
 * True when `lastSentAt` falls inside the inclusive `days`-day window before
 * `now`. Missing or unparsable timestamps are never "recently emailed".
 */
export function isRecentlyEmailed(
  lastSentAt: string | null | undefined,
  now: Date,
  days = 30,
): boolean {
  if (typeof lastSentAt !== "string") return false;
  const sent = Date.parse(lastSentAt);
  if (Number.isNaN(sent)) return false;
  return sent >= now.getTime() - days * DAY_MS;
}

function uniqueListIds(ids: readonly string[] | undefined): string[] {
  return [...new Set(ids ?? [])];
}

/** Merges duplicate candidates (same id or same email) into one lead. */
function mergeCandidates(
  candidates: readonly AudienceLead[],
): AudienceLead[] {
  const byLeadId = new Map<string, AudienceLead>();
  const leadIdByEmail = new Map<string, string>();
  const order: string[] = [];

  for (const candidate of candidates) {
    const email = (candidate.email ?? "").trim().toLowerCase();
    const emailKey = email === "" ? null : email;
    const existingKey =
      byLeadId.has(candidate.id)
        ? candidate.id
        : emailKey !== null
          ? leadIdByEmail.get(emailKey)
          : undefined;

    if (existingKey === undefined) {
      const lead: AudienceLead = {
        ...candidate,
        list_ids: uniqueListIds(candidate.list_ids),
      };
      byLeadId.set(candidate.id, lead);
      order.push(candidate.id);
      if (emailKey !== null) leadIdByEmail.set(emailKey, candidate.id);
      continue;
    }

    const existing = byLeadId.get(existingKey);
    if (existing === undefined) continue;
    existing.list_ids = uniqueListIds([
      ...existing.list_ids,
      ...(candidate.list_ids ?? []),
    ]);
    // Keep both lookup keys pointing at the surviving lead so a later row with
    // either the same id or the same email cannot create a second entry.
    if (!byLeadId.has(candidate.id)) byLeadId.set(candidate.id, existing);
    if (emailKey !== null && !leadIdByEmail.has(emailKey)) {
      leadIdByEmail.set(emailKey, existingKey);
    }
  }

  return order.flatMap((id) => {
    const lead = byLeadId.get(id);
    return lead === undefined ? [] : [lead];
  });
}

function classifyLead(
  lead: AudienceLead,
  signals: AudienceSignals,
  now: Date,
  warningDays: number,
): { bucket: AudienceBucket; reason: AudienceReason } {
  const email = (lead.email ?? "").trim().toLowerCase();
  // A sequence sends email; a contact without an address cannot be enrolled.
  if (email === "") {
    return { bucket: "blocked", reason: "no_email" };
  }

  if (signals.suppressedEmails.has(email)) {
    return { bucket: "suppressed", reason: "suppressed_email" };
  }

  const domain = emailDomain(email);
  if (
    domain !== null &&
    signals.suppressedDomains.has(domain.toLowerCase())
  ) {
    return { bucket: "suppressed", reason: "suppressed_domain" };
  }

  // One active sequence per contact: a lead already being sequenced is not
  // eligible for another one until that enrollment ends.
  if (signals.activeEnrollmentLeadIds.has(lead.id)) {
    return { bucket: "blocked", reason: "active_enrollment" };
  }

  if (
    isRecentlyEmailed(
      signals.lastSentAtByLeadId.get(lead.id),
      now,
      warningDays,
    )
  ) {
    return { bucket: "warned", reason: "emailed_recently" };
  }

  return { bucket: "included", reason: "included" };
}

/**
 * Classifies every candidate into exactly one bucket. Suppressed leads never
 * appear in `included` or `warned`; the four buckets partition the deduped
 * audience.
 */
export function classifyAudience(
  candidates: readonly AudienceLead[],
  signals: AudienceSignals,
  now: Date,
): AudienceClassification {
  const warningDays = signals.warningDays ?? 30;
  const leads = mergeCandidates(candidates);

  const buckets: Record<AudienceBucket, AudienceEntry[]> = {
    included: [],
    warned: [],
    blocked: [],
    suppressed: [],
  };
  const entries: AudienceEntry[] = [];

  for (const lead of leads) {
    const { bucket, reason } = classifyLead(lead, signals, now, warningDays);
    const entry: AudienceEntry = { lead, bucket, reason };
    entries.push(entry);
    buckets[bucket].push(entry);
  }

  return {
    entries,
    buckets,
    counts: {
      included: buckets.included.length,
      warned: buckets.warned.length,
      blocked: buckets.blocked.length,
      suppressed: buckets.suppressed.length,
    },
  };
}
