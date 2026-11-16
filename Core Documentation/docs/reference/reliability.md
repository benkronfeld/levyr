# Reliability, observability, and failure-proofing (planned — M9)

> **Purpose:** Make Gatherer safe to run real networking through: every background job proves it ran, every silent breakage becomes visible, safety invariants are checked continuously, and recovery can never resend an email.
>
> **Scope:** Requirements and the planned design for M9. It describes what will be built, not what exists. The milestone criteria are in spec §1.6 M9; status lives in `project_status.md`. This document does not change the production app, schema, or deployment until M9 starts.
>
> **Status:** Planned; not implemented. M9 comes after M8 and before the demo site.

## What "reliable" means here

Gatherer replaces a hosted outreach platform, so reliability has to be based on evidence, not on the happy path. Five properties define M9:

1. **No silent failure.** Every scheduled job and every send/poll outcome leaves a durable record. A job that stops firing, crashes, or does nothing is distinguishable from one that worked.
2. **No unsafe recovery.** No path — automatic or manual — resends an email whose delivery is unknown. Reconciliation by RFC 822 Message-ID comes first.
3. **Visible degradation.** A paused mailbox, stale job, stalled sequence, or broken invariant shows in the app before Ben notices missing follow-ups.
4. **Fast diagnosis.** One Health surface answers: are sends going out, is tracking working, what broke last, and what should I do.
5. **Recoverable data.** Backup retention is confirmed, a restore is rehearsed, and the steps are written down.

## Failure model

| Failure | Blind spot today | M9 response |
|---|---|---|
| The tick stops firing (job disabled, URL or secret changed) | The queue silently stalls; only Supabase/Vercel logs show it | Tick heartbeat, stale-heartbeat banner, alert |
| The tick runs but throws on every run | No in-app trace | Failed `cron_runs` row with the error, alert |
| The poll stops firing or stops advancing its cursor | Replies go unrecorded, so sequences keep running | Poll heartbeat, cursor-lag check, invariant findings, weekly canary |
| The poll runs but matching or classification regresses | Silent until a reply is missed | Error log, invariant findings, canary, fault-injection tests |
| A send outcome is ambiguous | Reconciled in code, but only visible in logs | Error log and Health rows for stuck/failed messages |
| A sequence stalls (`after_send_pending` stuck, no next message, past-due row) | Only visible by inspecting SQL | Invariant checks and Health queue state |
| A mailbox is paused for a revoked token | Visible in Settings, but only if Ben looks | Alert, app-shell banner |
| A message is sent twice | Unique `(enrollment_id, step_id)` and RFC 822 reconciliation exist | Independent duplicate-send invariant that reports any violation |
| The database is lost or corrupted | Supabase backups exist but are unverified | Restore rehearsal and a documented recovery runbook |

## Planned design

### New durable state

Three additive tables (final names settled at implementation):

- **`cron_runs`** — one row per tick and poll run: job, run id, started at, finished at, outcome, counters (claimed/sent/processed/events), error code, safe error message. A start without a finish is itself a signal (hung run). Rows older than 30 days are purged.
- **`app_errors`** — deduplicated operational errors: scope, code, safe message, structured context without secrets or email content, occurrence count, first/last seen, resolved at. Unresolved rows drive the Health page and alerts.
- **`recovery_actions`** — audit trail for manual recovery: action, target table/id, detail, outcome, timestamp. Written by the server only.

M9 changes no existing table unless an implementation check finds a missing index on the health queries; any such change is additive and migration-only.

### Heartbeats and thresholds

- The tick writes a `cron_runs` row at start and completes it at finish, every run, including runs that find nothing due.
- The poll does the same per run, with per-mailbox counters and the current `history_id`.
- Warning thresholds: tick silent for 5 minutes, poll silent for 15 minutes. Alert thresholds: 10 and 30 minutes. The thresholds are constants in one module and shown in the UI, not scattered through the code.
- Durations, counters, and error codes are displayed; raw logs remain the debugging detail.

### Health surface

A **Health** page under Settings (Settings is already the operational surface) plus a compact app-shell banner that appears only when something is wrong. Sections:

| Section | Shows |
|---|---|
| Jobs | Last success, last failure, duration, counters, stale warning per job |
| Queue | Due now, overdue, stuck `sending`, `after_send_pending`, `failed`, stopped enrollments, next send per mailbox |
| Errors | Unresolved deduplicated errors, occurrence counts, first/last seen, dismiss/resolve |
| Invariants | Last check time and any current findings |
| Mailboxes | Status, token age, last successful send/check |
| Backups | Last confirmed backup and the restore-runbook link |

Every count links to the affected records (or a filtered view) so the page is a starting point, not a dead end.

### Invariant checks

A fast SQL-backed check runs at the end of each tick (or hourly if the cost grows) and reports findings without repairing them:

1. A scheduled or active send to a suppressed email or domain.
2. An active enrollment whose lead has replied, bounced, or unsubscribed.
3. A duplicate send for the same `(enrollment_id, step_id)`, or the same `gmail_message_id` on more than one sent row.
4. A scheduled message whose `scheduled_at` is in the past beyond the tolerance.
5. An active enrollment with no scheduled or sending next message.
6. A `sending` row older than the reconciliation window.
7. An `after_send_pending` row older than the tolerance.

Each finding is written to `app_errors` with a dedupe key (so a persistent violation counts once), shown on the Health page, and covered by a unit test that seeds the violation and asserts detection. Findings are data; repairs happen only through recovery controls, never by an automatic rewrite.

### Alerting

- The alert transport must not depend on the failing component. **Recommended:** an owner-only webhook (for example a personal ntfy or Telegram bot) configured by an optional `ALERT_WEBHOOK_URL`. Sending a self-email through Gmail is a fallback only, because Gmail is exactly the component that may be down.
- One alert per dedupe key until acknowledged, with a bounded repeat interval (for example once per six hours). No alert storms.
- Content: what failed, when, the dedupe key/finding id, and the runbook link. Never message bodies, recipient content, or tokens.
- The in-app banner remains until the condition clears or is acknowledged; it is not silently dismissible while the failure is active.

### Recovery controls

| Action | Safety rule |
|---|---|
| Requeue a `failed` message | Only after a Gmail Sent check by RFC 822 id proves it was never sent; otherwise mark it sent |
| Reset a stuck `sending` row | Run the same reconciliation as the tick first; found → sent, not found → increment per policy |
| Re-run the poll from the last good cursor | Idempotent event writes (`events.source_message_id`) make this safe |
| Reconnect a paused mailbox | Normal OAuth flow; preserves the daily cap and queue position |
| Reactivate a stopped enrollment | Explicit confirmation; refuses when the lead is suppressed, replied, or bounced; schedules the next step inside the valid window |

Every action requires the owner session, is written to `recovery_actions`, and has no "send now" or "resend" variant. Raw SQL and token-key changes are never exposed in the UI.

### Backups and restore

- Confirm the Supabase plan's backup retention and what it covers.
- Rehearse one restore into a scratch/local database from a dump, then verify row counts, a sample enrollment/message/event chain, RLS behavior, and that the restored app can read.
- Document the steps, expected duration, and recovery point objective in the runbook. Note explicitly that Gmail-side state (sent mail, history cursors) is not restored by a database restore.

### Weekly canary (open decision)

A canary proves sending and tracking end to end: send one message from the owner's mailbox to an address Ben controls, reply to it, and confirm the poll records the reply and stops the enrollment. It costs one send and should be weekly or on demand. It is the only check that proves classification and matching still work against real Gmail.

### Tests

Fault-injection coverage for the failure paths that matter:

- A 5xx or timeout after a successful Gmail send never resends and reconciles to `sent`.
- A crash between claim and send leaves a `sending` row that reconciliation resolves without a second send.
- Duplicate poll delivery writes one event.
- Concurrent ticks return different messages and keep the daily cap and gap.
- An expired history cursor falls back to the sweep and resumes.
- A suppression race returns 409 and blocks the send.
- A stale heartbeat, a stalled `after_send_pending` row, and each invariant violation are detected and surfaced.
- Timezone/DST boundaries for send windows, weekdays, and daily caps.

## Acceptance checklist

Mirrors spec §1.6 M9; each item is verified on the deployed Vercel app:

- [ ] Tick and poll heartbeats exist; a stale job produces a banner and an alert.
- [ ] The Health page shows jobs, queue, errors, invariants, mailboxes, and backup status with links to records.
- [ ] Deduplicated errors are logged without secrets or email content and can be resolved.
- [ ] Each invariant is detected from a seeded violation and has a test.
- [ ] Alerts reach Ben independently of the failing component, deduplicated until acknowledged.
- [ ] Recovery actions refuse to resend and are audit-logged.
- [ ] Backup retention is confirmed and one restore is rehearsed.
- [ ] Fault-injection tests pass.
- [ ] The runbook is written and linked from the Health page.
- [ ] A clean week on production ends with no stale heartbeat and no unresolved invariant finding.

## Open decisions (resolve when M9 starts)

- **Alert transport:** owner-only webhook (recommended) versus Gmail self-email versus both. Any choice adds at most one optional secret.
- **Canary:** include it in M9 or leave it as an on-demand recovery check.
- **Health route:** `/settings/health` versus a dedicated `/status` page. Settings is recommended because sign-out and operational controls already live there.
- **Third-party error tracking:** stay database-only (recommended for a single-user app) or add a hosted tracker such as Sentry.
- **Retention:** how long to keep `cron_runs`, `app_errors`, and `recovery_actions` (30 days for runs is the default assumption).
