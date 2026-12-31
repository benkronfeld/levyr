# Reliability runbook (M17)

> **Purpose:** what to do when Levyr stops working, or says it has.
>
> **Status:** built locally, not deployed or verified. Its migrations are applied to the linked project (2026-12-26). The milestone criteria are spec §1.6 M17; status lives in `project_status.md`.

Start at **Settings → Health** (`/settings/health`). A banner appears on every page while something is wrong.

## Never do this

- Never resend an email by hand because its row says `failed` or `sending`. Use the recovery action: it looks in Gmail first.
- Never set a message back to `scheduled` with SQL.
- Never change `TOKEN_ENCRYPTION_KEY`. Stored Gmail tokens become unreadable.
- Never email a contact who replied or bounced.

## How problems show

| Record | What it is |
|---|---|
| `cron_runs` | One row per tick and poll: start, finish, outcome, counters, error code. Kept 30 days |
| `app_errors` | One row per distinct problem, with a count and first/last seen. No email content or tokens |
| `recovery_actions` | Every recovery attempt and its outcome (done, refused, error) |

Thresholds (`lib/health/thresholds.ts`):

| Check | Value |
|---|---|
| Tick: warn / alert | 5 / 10 minutes without success |
| Poll: warn / alert | 15 / 30 minutes without success |
| Stuck `sending`, or follow-up not scheduled after a send | 20 minutes |
| Overdue scheduled email | 30 minutes past due with nothing allowing a wait |
| Repeated send failures | 3 in an hour |
| Repeat alert | at most once per 6 hours until acknowledged |

## Alerts

An email to `OWNER_EMAIL`, sent from any active mailbox. It does not count against the daily cap and has no tracking pixel. **Acknowledge** stops repeats; **Resolve** closes the row. Closed problems that are still true open again.

**No email arrives** if every mailbox or Gmail itself is down, or if both cron jobs stop together. Only the banner shows those, so open the app if mail seems quiet.

## Failures and what to do

| You see | Likely cause | Do this |
|---|---|---|
| "Sending has stopped running" | cron-job.org job disabled, wrong URL or secret, or the deploy is failing | Check the job's history on cron-job.org, then the Vercel function logs for `/api/cron/tick`. `CRON_SECRET` must match |
| "Reply checking has stopped running" | Same, for `/api/cron/poll` | Same checks. Then **Check for replies now**. Until it runs, follow-ups can go to people who replied, so disable the tick job if it will take long |
| Job runs but fails | Database or Gmail error | Read the error code on the Health page and the Vercel log for that time |
| A mailbox is paused | Google revoked or expired the token | **Reconnect** (normal Google sign-in). The queue and daily cap are kept |
| Email stuck in `sending` | The send's result was lost | **Reconcile**. Found in Gmail: recorded as sent. Not confirmed: left alone, then marked `failed` after the attempt limit. Nothing is resent |
| Email `failed` | Gmail rejected it, or it could not be confirmed | Fix the cause, then **Requeue** |
| Contact stopped but should continue | A failure or a manual stop | **Reactivate**, or **Requeue** if the step's row is `failed` |
| Active contact who replied or bounced | A race or a missed poll | Stop them in the sequence. Check the poll is running |
| Scheduled email to a bounced address | Same address in another sequence | Stop that enrollment |
| Same Gmail message recorded twice | A bug | Look in the mailbox's Sent folder to see whether two emails went out. Do not dismiss until you know |

## What recovery refuses

Requeue and reactivate change nothing when:

- Gmail cannot be read completely;
- Gmail or the database shows a reply or bounce from the address;
- Gmail holds an unrecorded email to the address sent since the contact was enrolled (a requeue records it as sent instead, only when exactly one matches the stored subject or Message-ID);
- the contact was deleted, has no address, or is active in another sequence;
- the sequence cannot send or is paused, the mailbox is not active, or an earlier send is unresolved.

After a requeue finds the email already sent, the contact stays stopped until you reactivate them. None of the actions sends anything itself: the tick does, inside the send window.

## Two-day checks (M21)

Settings → Health → **Two-day checks**. A daily scheduler job calls `POST /api/cron/healthcheck`, which runs only when 47 hours have passed since the last **scheduled** run (**Run now** does not move the schedule). No run of either kind for more than 50 hours alerts as stale. Each warn or fail is one `app_errors` row (scope `healthcheck`), emailed **once** (no 6-hour repeat) and closed when the check passes; the stale alert does repeat. A check that is renamed or removed leaves its row to be resolved by hand. If results cannot be stored (migration not applied), the run answers 500 and alerts nothing. Each check has 10 seconds. None sends sequence email, makes a paid lookup or writes to `leads`, `messages` or `enrollments`. Results are kept 90 days.

Scheduler job (Supabase SQL editor; `<APP_URL>` and `<CRON_SECRET>` as for the tick):

```sql
select cron.schedule('gatherer-healthcheck', '17 8 * * *', $$
  select net.http_post(
    url := '<APP_URL>/api/cron/healthcheck',
    headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>')
  );
$$);
```

### App checks

| Key | Fails or warns when | Fix |
|---|---|---|
| `tick_heartbeat`, `poll_heartbeat` | Warn: late. Fail: stopped or never ran | As for "has stopped running" above |
| `invariants` | Fail: any M17 finding | Open the finding under Attention |
| `queue` | Fail: overdue or stuck sending. Warn: follow-up unscheduled, or failed messages | Recovery actions above |
| `errors` | Warn: any unresolved error | Fix, then Resolve |
| `migrations` | Fail: a repository migration is not applied. Warn: the database has one this build lacks | `npx supabase db push --remote`, or deploy |
| `row_level_security`, `write_grants` | Fail: a table without RLS, or `anon`/`authenticated` can write | Add a migration that fixes it |
| `storage_buckets` | Fail: `email-attachments`, `profile-documents` or `profile-photos` missing, or public when it should not be | Check the bucket and its migration |
| `env_vars` | Fail: a sign-in, send or AI variable is missing. Warn: pixel, finder, search or MCP | Set it in Vercel and redeploy |
| `spend`, `wondev_spend` | Warn: 80% of $49, or of the won.dev budget | Settings → Usage |
| `wondev_source` | Warn: the usage bar has nothing to fill against | Set a won.dev budget (`PATCH /api/settings`; there is no field in the app) |
| `mailboxes` | Fail: paused, token refresh or Gmail failed. Warn: none connected | Reconnect |
| `history_cursor` | Warn: more than 50 new messages waiting. Fail: cursor expired or missing | Re-run the reply check |
| `endpoint_auth` | A cron or owner endpoint did not refuse a call without credentials | Treat as a security fault; check the deploy and `proxy.ts` |
| `tracking_pixel` | The pixel did not return a GIF | Check the deploy logs |
| `mcp_endpoint` | Fail: MCP or its OAuth metadata did not respond. Warn: not configured | Set the `MCP_*` variables |
| `mcp_grants` | Warn: an expired connection | Settings → Profile: disconnect and add it again |
| `public_pages` | The landing page, `/login`, `/dashboard` redirect or favicon failed | Check the deploy |

### Demo checks

Probed from production at `DEMO_URL`. A demo that is down fails only these.

| Key | Checks | Fix |
|---|---|---|
| `demo_reachable`, `demo_noindex`, `demo_fixtures`, `demo_chat` | It answers, is `noindex`, has its sample data, and its chat route rejects an empty request without charge | Redeploy the demo |
| `demo_isolation` | No Gmail key and no production variable | Remove the variable from the demo project and redeploy |
| `demo_refused_routes` | Cron, pixel, send and mailbox routes are refused | Check `demoProxy` in `proxy.ts` |
| `demo_store`, `demo_spend` | The invite store is reachable and spend is under the global cap | Check the demo's Supabase project and `DEMO_GLOBAL_CAP_USD` |

`GET /api/demo/health` is public and returns booleans only.

## Backup and restore

1. In the Supabase dashboard, open **Database → Backups** and record what the plan actually keeps. The free plan may keep none; if so, take your own dumps: `npx supabase db dump --data-only -f backup.sql` (and `-f schema.sql` without `--data-only`). Store them outside the repo: they contain contacts and email bodies.
2. Rehearse into a local or scratch database, never production. Apply the migrations, load the data dump, then check row counts, one contact's enrollment → message → event chain, that signed-out reads return nothing, and that the app reads the data.
3. For a real restore, first disable both cron jobs. A restore rewinds the database but not Gmail: emails sent since the backup look unsent and would be sent again. Before re-enabling the tick, run the poll, then compare each mailbox's Sent folder since the backup with the queued rows, and record or stop every match.
4. Record the date, how long it took, and the newest data recovered.

## Tests

Fault-injection tests (`*.fault.test.ts`, `time-window.dst.test.ts`) cover lost send results, a crash between claim and send, duplicate poll delivery, an expired history cursor, a bounce race and DST. Concurrent claiming and the daily cap live in SQL: with a local Supabase and no scheduled messages, run `LOCAL_SUPABASE_SERVICE_ROLE_KEY=... node scripts/check-claim-concurrency.mjs`.

## Acceptance, on the deployed app

- [ ] A stale job produces a banner and an alert email.
- [ ] The Health page shows jobs, queue, errors, checks and mailboxes, with links to records.
- [ ] Backup retention is confirmed and one restore is rehearsed.
- [ ] A clean week: no stale job and no unresolved check finding.
