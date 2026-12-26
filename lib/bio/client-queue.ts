/**
 * Browser-side bio generation for CSV imports. Up to 1,000 rows cannot be
 * generated inside the import route's time limit, so the browser asks for one
 * bio per request instead. The queue lives at module level, so it keeps going
 * after the dialog closes and across in-app navigation; a reload or closed tab
 * drops what is left (`scripts/backfill-bios.mjs` picks those up).
 */

import type { CsvKind } from "@/lib/import/csv";

const CONCURRENCY = 2;
/** A provider that keeps failing is likely out of quota; stop paying for it. */
const MAX_CONSECUTIVE_FAILURES = 5;

const queue: string[] = [];
let workers = 0;
let consecutiveFailures = 0;

async function requestBio(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { method: "POST", keepalive: true });
    if (!response.ok) return false;
    const body = (await response.json()) as { reason?: unknown };
    // An empty search or ungrounded answer is about the record, not the provider.
    return !["not_configured", "search_failed", "model_failed"].includes(
      String(body.reason),
    );
  } catch {
    return false;
  }
}

async function drain(): Promise<void> {
  workers += 1;
  for (let url = queue.shift(); url !== undefined; url = queue.shift()) {
    // Each URL is requested once; a failure is never retried.
    consecutiveFailures = (await requestBio(url))
      ? 0
      : consecutiveFailures + 1;
    if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) queue.length = 0;
  }
  workers -= 1;
}

export function queueBios(kind: CsvKind, ids: readonly string[]): void {
  if (workers === 0) consecutiveFailures = 0;
  const base = kind === "leads" ? "/api/leads" : "/api/companies";
  queue.push(...ids.map((id) => `${base}/${id}/bio`));
  while (workers < CONCURRENCY && workers < queue.length) void drain();
}
