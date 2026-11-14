# Architecture

> **Purpose:** Detail the system design and how components interact.
>
> **Scope:** Runtime components, request and data flows, persistence, scheduling, security boundaries, deployment topology, and external integrations. Product requirements live in `gatherer-project-spec.md`; milestone tracking lives in `project_status.md`; deep dives on individual complex flows live in `docs/reference/` and are indexed in `reference_docs.md`.
>
> **Maintenance:** Update this file whenever a component is added or removed, a boundary moves, or a data flow changes. Keep it descriptive of the system as built, not as planned — note planned pieces explicitly as such.

## Constraints that shape the design

- **Single user, private.** One Supabase Auth account (Ben). No signup, no teams, no roles.
- **Vercel free cron runs once a day**, so scheduling cannot live on Vercel. Supabase `pg_cron` + `pg_net` own it and call back into Vercel.
- **Postgres is the queue.** There is no external job runner or message broker. Claiming, retries, gaps, and limits are all expressed in SQL and table state.
- **Never double-send.** The claim path plus crash reconciliation are designed around this invariant.
- **Provider boundaries** — Hunter sits behind an interface; Gmail, DeepSeek, and Tavily are called through small server-side adapters.

## Component map

| Component | Technology | Responsibility |
|---|---|---|
| Web UI | Next.js App Router, React, Tailwind, shadcn/ui, TanStack Table | Leads, Companies, Finder, Sequences wizard, Inbox, Engagement, Templates, Settings |
| Route handlers | Next.js server (single Vercel deployment) | Auth checks, Zod validation, service-role DB writes, orchestration of external APIs |
| Database | Supabase Postgres with RLS | All durable state: queue, enrollments, events, cache, suppression |
| Auth | Supabase Auth (email + password) | Session issuance; `app_owner` + `is_owner()` enforce the single owner |
| Scheduler | Supabase `pg_cron` + `pg_net` | `POST /api/cron/tick` every minute, `POST /api/cron/poll` every 5 minutes |
| Gmail integration | Google OAuth 2.0 + Gmail API | Send sequence mail and manual replies; read history for replies/bounces |
| Finder | Hunter Email Finder (swappable provider) | Email lookup, cached in `found_emails` |
| AI | DeepSeek + Tavily via Vercel AI SDK | Research → draft → humanize; Finder bios |
| Tracking | Public token-keyed endpoints | Open pixel and opt-out link |

## Interaction flows

### 1. Sequence launch

1. UI submits the wizard's audience snapshot, step content, and settings.
2. Route handler creates `enrollments` (status `active`) and one `messages` row per enrollment for step 0, with `scheduled_at` inside the sequence window.
3. Steps become immutable; the sequence moves from `draft` to `active` and records `launched_at`.

### 2. Send tick (`/api/cron/tick`, every minute)

1. Authenticate with `Authorization: Bearer $CRON_SECRET` (constant-time compare).
2. Run the claiming query (spec §2.3) in one transaction: active enrollment + active sequence + active mailbox, due `scheduled_at`, past `next_send_not_before`, inside ISO weekday and local send window, under the mailbox's `daily_cap`.
3. Claim with `FOR UPDATE SKIP LOCKED`, set `status='sending'`, and set `mailboxes.next_send_not_before = now() + random(min_gap_seconds..max_gap_seconds)` in the same transaction.
4. Re-check live before send: existing Gmail thread for replies/bounces, `suppression` by email or domain, enrollment still `active`.
5. Render subject/body (attributes + fallbacks + optional opt-out + pixel), send via Gmail API, persist `gmail_message_id`, `thread_id`, `rfc822_message_id`, set `sent`, create the next step's message.
6. On failure apply the retry policy (exponential backoff for 429/5xx; permanent failure → `failed`/`bounced`; revoked token → mailbox `paused`).

### 3. Reply and bounce poll (`/api/cron/poll`, every 5 minutes)

1. For each active mailbox, call `history.list` from the stored `history_id`.
2. Match new messages to known `thread_id`s, ignoring mail sent from our own mailboxes (including Gatherer manual replies).
3. Classify: reply, bounce (mailer-daemon), or unsubscribe/stop by keyword.
4. Write `events`, update enrollments (`replied`/`bounced`/`stopped`), add suppression where required, advance `history_id`.
5. On an expired history ID (404), fall back to a full recent-thread sync for active enrollments.

### 4. Manual reply from Inbox

1. UI requests the thread live from Gmail (`GET /api/inbox/threads/:threadId`).
2. `POST .../reply` sends from the original mailbox in the same thread, preserving subject and setting `threadId`, `In-Reply-To`, and `References`.
3. Record in `manual_replies` (no pixel, no opt-out, no daily-cap contribution). A failure keeps the draft and surfaces an error.

### 5. Open pixel and opt-out

- `GET /api/t/o/{token}.png` records an `open` event, flags `probable_proxy` (early fetch, Google image proxy, Apple Mail privacy relay), ignores Ben's own views, and always returns a 1×1 GIF.
- `GET /u/{token}` adds the recipient to suppression and confirms.

### 6. Finder lookup

1. Check `found_emails` by normalized (name, domain, provider). Hit = no credit spent.
2. Miss → call the provider adapter, store the result regardless of status.
3. Return only `valid` / `accept_all`; other statuses stay stored but hidden.
4. For a shown result, generate (or return cached) a three-sentence bio via Tavily → DeepSeek. Bio failure is non-fatal.
5. "Add to list" is the only path from Finder into `leads`.

### 7. AI personalization

Lead context → Tavily search → DeepSeek draft → humanize pass → return draft + source URLs. Nothing is persisted or sent until Ben confirms. Empty search degrades to the plain template.

## Persistence overview

| Group | Tables |
|---|---|
| Sending | `mailboxes`, `templates`, `sequences`, `sequence_steps` |
| Audience | `folders`, `lists`, `leads`, `lead_list_members`, `companies`, `tags`, `company_tags`, `company_list_members` |
| Engine | `enrollments`, `messages`, `events`, `manual_replies`, `suppression` |
| Finder | `found_emails` |
| Config / identity | `settings` (single row, `id = 1`), `app_owner` |

Key relationships: `sequences.mailbox_id → mailboxes`; `sequence_steps.sequence_id → sequences`; `enrollments(sequence_id, lead_id)`; `messages.enrollment_id → enrollments`, `messages.step_id → sequence_steps`; `events.message_id/enrollment_id`; `manual_replies.enrollment_id` nullable.

Notable constraints:

- `one_active_enrollment_per_lead` — partial unique index on `enrollments(lead_id) where status='active'`.
- `messages_due` — partial index on `scheduled_at where status='scheduled'`.
- `found_emails_lookup` — unique on `(lower(full_name), lower(domain), provider)`.
- `leads.email` is `citext` and globally unique.

## Security boundaries

| Boundary | Control |
|---|---|
| Browser → app | Supabase session; middleware compares session email to `OWNER_EMAIL` |
| Browser → database | `authenticated` role has **SELECT only**; RLS policies call `is_owner()` |
| Server → database | Service-role key, server-only |
| Supabase scheduler → Vercel | `Authorization: Bearer $CRON_SECRET`, constant-time compare |
| Recipient → app | Token-keyed public pixel/opt-out endpoints; no data leakage |
| Secrets at rest | Gmail refresh tokens AES-256-GCM; key in env and never rotated |
| Third-party | Hunter, DeepSeek, Tavily keys server-only |

## Deployment topology

- **Vercel:** one Next.js deployment, production branch `main`; app routes, cron endpoints, pixel, and opt-out all served from the same origin.
- **Supabase:** hosted Postgres + Auth + scheduler; migrations applied only via `supabase/migrations/`.
- **Google Cloud:** OAuth client with exact redirect URIs for localhost and the production callback.
- **Env:** every variable from `.env.example` must exist in Vercel production.

## Failure and recovery

| Failure | Response |
|---|---|
| Crash after claim, before/after send | Rows in `sending` >10 min reconciled by Gmail Sent search on `rfc822_message_id` before retry |
| 429 / 5xx from Gmail | Exponential backoff, max 3 attempts |
| Permanent bad address | `failed` message, `bounced` enrollment, remaining steps cancelled |
| Revoked/expired token | Mailbox `paused`, queue halts, UI shows Reconnect |
| Expired Gmail history ID | Full recent-thread sync for active enrollments |
| Tavily/DeepSeek unavailable | Bio omitted; personalization falls back to template |

## Current gaps

The application layer does not exist in the repo yet. Until it is scaffolded, this document describes the specified design; update it to match implementation as components land. See `project_status.md`.
