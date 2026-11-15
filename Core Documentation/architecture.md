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
| Web UI | Next.js 16 App Router, React 19, Tailwind v4 (Turbopack), shadcn/ui, TanStack Table v8 | The M1 app shell (collapsible left nav, sub-page column, placeholder routes), M2's list-scoped People and Companies screens, and the temporary `/spike` console. M3–M8 feature screens are planned. |
| Route handlers | Next.js server (single Vercel deployment) | Authoritative owner checks (`requireOwner`/`getOwner`), Zod validation, service-role DB writes, orchestration of external APIs. `proxy.ts` is an optimistic gate, not the authorization boundary. |
| Audience API | Next.js handlers under `app/api/{folders,lists,leads,companies,tags}/**` | Owner-gated CRUD for folders, lists, memberships, leads, companies, and tags; shared Zod schemas, `apiOwnerGate()`, `json`/`apiError` with `no-store`, and `DataError` mapping |
| Audience repositories | `lib/supabase/{folders,lists,leads,companies,tags}.ts`, `lib/{lists,leads,companies}/**` | Pure tree/search/status/tag logic and list-scoped paginated queries; hydrates memberships and derived sending status |
| Database | Supabase Postgres with RLS | All durable state: queue, enrollments, events, cache, suppression |
| Auth | Supabase Auth (email + password), M1 | Session issuance through `proxy.ts` and the server Supabase client; single-owner `OWNER_EMAIL` allowlist; `app_owner` + `is_owner()` enforce owner-only RLS reads. The M0 spike gate remains alongside it temporarily. |
| App shell | Client components under `components/app-shell/` | Collapsible left nav, sub-page column, mobile drawer, Settings pinned at the bottom, owner email and sign-out |
| Scheduler | Supabase `pg_cron` + `pg_net` | `POST /api/cron/poll` exists now (M0 spike-level reply/bounce polling, every 5 minutes); `POST /api/cron/tick` and the event/enrollment side of polling are planned for M4 |
| Crypto | `lib/crypto/*` | AES-256-GCM refresh-token envelope, lazily parsed key, HMAC spike-gate token |
| Gmail adapter | Google OAuth 2.0 + Gmail API through `lib/gmail/*` | OAuth exchange/refresh, MIME construction, send, profile, `history.list`, metadata, classification and spike matching |
| M0 spike routes | Next.js Node-runtime handlers under `app/api/mailboxes/**`, `app/api/spike/**`, and `app/api/cron/poll/**` | Connect/callback, gate unlock, MIME send, history check, forced token refresh, and the automatic `CRON_SECRET`-authenticated poll; force-dynamic with `no-store` responses |
| Finder | Hunter Email Finder (swappable provider) — planned for M7 | Email lookup, cached in `found_emails` |
| AI | DeepSeek + Tavily — planned for M8 | Research → draft → humanize; Finder bios |
| Tracking | Public token-keyed endpoints — planned for M4 | Open pixel and opt-out link |

## Interaction flows

Flows 1–7 below describe the specified M3–M8 behavior. M1 authentication and the app shell exist (flow 0), M2 leads and companies exist (flow 0.2), and the spike-level part of flow 3 (mailbox history polling that records replies and bounces on `spike_sends`) exists. The event/enrollment/suppression steps of flow 3 and the rest of flows 1–7 do not.

### 0. Authentication and app shell (M1)

1. `GET /login` renders the single-account email + password form. The `signIn` Server Action validates with the shared Zod schema, calls `signInWithPassword` through the server Supabase client, rejects a non-owner account, and redirects to a validated `next` path or `/leads`.
2. `proxy.ts` (Next 16 Proxy, Node runtime) refreshes the Supabase session cookies on every non-static request. It leaves `/login`, `/api/cron/*`, `/api/mailboxes/callback`, and future recipient endpoints public; returns JSON 401 for other APIs; and redirects other pages to `/login?next=...`.
3. `app/(app)/layout.tsx` calls `requireOwner()` (`auth.getUser()` plus the `OWNER_EMAIL` allowlist) before rendering the shell. Every mutating route handler and Server Action re-checks the owner because service-role writes bypass RLS.
4. The shell renders the collapsible left nav, the section sub-page column, and the section pages (M2 fills Leads; the rest remain placeholders until later milestones); Settings is pinned at the bottom and sign-out clears the session.

### 0.1 M0 Gmail spike (temporary)

The spike is a throwaway console that proves OAuth, send, reply detection, bounce detection, and token survival before feature work. Full detail is in [`docs/reference/gmail-oauth.md`](docs/reference/gmail-oauth.md).

1. Ben opens `/spike` and unlocks it with `CRON_SECRET`. The unlock route compares the key in constant time and sets an HMAC-signed `gatherer_spike` cookie (12 hours). Every M0 route except the unlock route and the OAuth callback rejects requests without a valid cookie.
2. `GET /api/mailboxes/connect` redirects to Google with the frozen `gmail.send` + `gmail.readonly` scopes, `access_type=offline`, and a state nonce stored in the `gatherer_oauth_state` cookie (path `/api/mailboxes`, 10 minutes).
3. `GET /api/mailboxes/callback` verifies the state, exchanges the code, requires a refresh token and both scopes, reads `users.getProfile` for the address and initial `historyId`, encrypts the refresh token, and upserts the mailbox. Reconnecting preserves `daily_cap`, `created_at`, `next_send_not_before`, and an existing `history_id`.
4. `POST /api/spike/send` builds the MIME message locally with a generated RFC 822 `Message-ID`, records a `spike_sends` row with status `sending` **before** calling Gmail, sends, then marks the row `sent`. A send that succeeds but fails to persist returns 200 with `persisted: false` and is never retried automatically.
5. `GET /api/spike/check` walks `history.list` from the stored cursor, fetches metadata, classifies each message (own → bounce → unsubscribe → reply → ignore), matches replies and bounces to spike sends, and records reply/bounce timestamps. The cursor advances by compare-and-swap. An expired cursor (404) is reset from the profile and followed by an `in:anywhere newer_than:2d` sweep.
6. `POST /api/spike/token-status` forces a refresh and reports the token age so the day-8 check can be run.
7. Automatic polling: Supabase `pg_cron` calls `POST /api/cron/poll` every five minutes with `Authorization: Bearer $CRON_SECRET` (constant-time check). It runs the same mailbox check as `/api/spike/check` for every active mailbox, up to 50 new messages each, and records replies and bounces on `spike_sends`. The `/spike` page refreshes itself every minute, so no manual click is needed; "Check now" is only for an immediate result.

### 0.2 Leads and Companies (M2)

1. `GET /leads` (People) and `GET /leads/companies` are server pages behind `requireOwner()`. Each loads its list tree (`getListTree(type)`), resolves `?list_id` to a real list (or the first list, or an empty state), redirects a stale id to the canonical URL, then reads one page of rows from `lib/supabase/{leads,companies}.ts`. A malformed page value or over-long search falls back field by field rather than failing the page.
2. The client workspace portals its list panel (folders, lists, unfiled group) into the section sub-nav through `SidebarSlot` / `SidebarSlotProvider` (`components/app-shell/sidebar-slot.tsx`), so folders and lists sit directly under the People/Companies segmented control and the table gets the full content width. On mobile the panel is behind a "Lists" disclosure in the same column. The page content is a TanStack Table with fixed newest-first pagination and a debounced `SearchInput`. Search and paging update the URL (`router.replace`/`router.push`) and re-render the server page.
3. Mutations use the M2 APIs: folders and lists POST/PATCH/DELETE; list membership POST/DELETE; leads POST/PATCH/DELETE; companies POST/PATCH/DELETE; tags GET/POST and company tag POST/DELETE. Dialogs validate with the same Zod schemas as the handlers, then call `router.refresh()` (or navigate to the affected list) to re-read server data.
4. Lead rows are hydrated with every `list_ids` membership (batched query) and a `sending_status` derived from the latest enrollment (`lib/leads/status.ts`), never stored on `leads`. Company rows are hydrated with their tags and all `list_ids`, because the list-filtered join alone does not reveal other memberships.
5. Search is a sanitized ILIKE across fixed column lists (`LEAD_SEARCH_COLUMNS` / `COMPANY_SEARCH_COLUMNS`), escaping LIKE and PostgREST metacharacters; pagination is `created_at desc, id desc` so pages never overlap.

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

**M0 status:** the endpoint exists and performs steps 1–3 for every active mailbox, recording the result on `spike_sends`. Steps 4–5 (events, enrollments, suppression) arrive with M4/M6, along with the full-sync fallback for active enrollments.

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
| Temporary (M0) | `spike_sends`; `mailboxes.token_issued_at` is an additive column |

`spike_sends` exists only so the M0 console can match replies and bounces to the email that produced them across serverless restarts. It is owner-only under RLS with a SELECT grant to `authenticated`, and is folded into `messages` or dropped when M4 lands. `mailboxes.token_issued_at` is not in spec §2.3; it records when the current refresh token was stored so the day-8 check can report its age. Reconnecting a mailbox refreshes it.

Key relationships: `sequences.mailbox_id → mailboxes`; `sequence_steps.sequence_id → sequences`; `enrollments(sequence_id, lead_id)`; `messages.enrollment_id → enrollments`, `messages.step_id → sequence_steps`; `events.message_id/enrollment_id`; `manual_replies.enrollment_id` nullable.

Audience membership is `lead_list_members` and `company_list_members`. Deleting a list cascades only its membership rows; a lead or company that belonged only to that list remains in its table but is unreachable from the list-scoped UI until it is added to another list. `lists.type` keeps the two audiences separate, and `folders.type` keeps folders from crossing them.

Notable constraints:

- `one_active_enrollment_per_lead` — partial unique index on `enrollments(lead_id) where status='active'`.
- `messages_due` — partial index on `scheduled_at where status='scheduled'`.
- `found_emails_lookup` — unique on `(lower(full_name), lower(domain), provider)`.
- `leads.email` is `citext` and globally unique.
- M2 support indexes — `lead_list_members(list_id, lead_id)`, `company_list_members(list_id, company_id)`, `lists(folder_id)`, `company_tags(tag_id)`, unique `tags(lower(name))`, and `leads`/`companies` `(created_at desc, id desc)` — in migration `20261115140000_m2_indexes.sql` (additive; no table, RLS, or grant changes).

## Security boundaries

| Boundary | Control |
|---|---|
| Browser → app (M1) | Supabase session; `proxy.ts` performs an optimistic redirect/401 and `app/(app)/layout.tsx` performs the authoritative `getUser()` + `OWNER_EMAIL` check. No signup route; the email allowlist is a second gate. |
| Browser → M2 audience APIs | Every method calls `apiOwnerGate()` (owner session) before any read or write; the handler uses the service-role client; `authenticated` remains SELECT-only under RLS. |
| Browser → M0 spike routes (temporary) | M1 adds the owner session. The HMAC-signed `gatherer_spike` cookie derived from `CRON_SECRET` remains the second layer: 12-hour expiry, constant-time key comparison at unlock, in-process 5/minute rate limit. |
| Google OAuth callback | State nonce in the `gatherer_oauth_state` cookie, httpOnly, `SameSite=Lax`, path `/api/mailboxes`, 10-minute expiry; every callback response clears it |
| Browser → database | `authenticated` role has **SELECT only**; RLS policies call `is_owner()`. The M1 hardening migration revokes write privileges that Supabase default privileges may have granted. |
| Server → database | Service-role key, server-only; every mutation re-checks the owner because RLS does not apply |
| Supabase scheduler → Vercel | `/api/cron/poll` exists (M0) with `Authorization: Bearer $CRON_SECRET` and a constant-time compare; `/api/cron/tick` arrives with M4 |
| Recipient → app (planned, M4) | Token-keyed public pixel/opt-out endpoints; no data leakage |
| Secrets at rest | Gmail refresh tokens AES-256-GCM with AAD `gatherer:refresh-token:v1`; key in env and never rotated after first connect |
| Secrets in transit to the browser | `GET /api/mailboxes` serializes an explicit public shape; `refresh_token_enc` never leaves the server |
| Third-party | Hunter, DeepSeek, Tavily keys server-only |

## Deployment topology

- **Vercel:** one Next.js deployment, production branch `main`; app routes, cron endpoints, pixel, and opt-out all served from the same origin. M0 and M1 are merged to `main` at `a2b6393`; M2 is uncommitted in the working tree. No production verification of this code has been recorded, and M2 has not been deployed.
- **Supabase:** hosted Postgres + Auth + scheduler; migrations applied only via `supabase/migrations/`. Local development and the deployed app share the same linked project, so they read and write the same `mailboxes` rows.
- **Google Cloud:** OAuth client with exact redirect URIs for both environments: `http://localhost:3000/api/mailboxes/callback` and the production callback. Each environment sets `GOOGLE_REDIRECT_URI` to its own value.
- **Env:** every variable from `.env.example` must exist in Vercel production.

## Failure and recovery

| Failure | Response |
|---|---|
| Crash after claim, before/after send (M4 design) | Rows in `sending` >10 min reconciled by Gmail Sent search on `rfc822_message_id` before retry |
| Crash between `spike_sends` insert and Gmail call (M0) | The row stays `sending`; nothing retries it automatically, and M0 has no reconciliation sweep |
| Gmail send succeeds, `spike_sends` update fails (M0) | Route returns 200 with `persisted: false` and the Gmail ids; the UI warns never to resend |
| 429 / 5xx from Gmail | Retryable error surfaced; the M0 adapter retries a network failure or 429/5xx once, and M4 adds exponential backoff |
| Permanent bad address | `failed` message, `bounced` enrollment, remaining steps cancelled (M4) |
| Revoked/expired token or `invalid_grant` on refresh | Mailbox set to `paused`; the UI shows Reconnect; send/check return `mailbox_not_active` |
| Token decryption failure (`TOKEN_ENCRYPTION_KEY` changed or envelope corrupt) | `TokenCipherError`; mailbox set to `paused`; token-status returns 409 `token_unreadable` |
| Expired Gmail history ID (404 or `invalidArgument` naming `startHistoryId`) | Cursor reset from a fresh profile `historyId`, then an `in:anywhere newer_than:2d` sweep (up to 100 messages) |
| Tavily/DeepSeek unavailable (M8) | Bio omitted; personalization falls back to template |

## Remaining gaps

The app, the Gmail adapter, the temporary M0 spike routes, `POST /api/cron/poll`, the M1 auth/shell layer, and M2 leads/companies exist and pass lint, typecheck, the unit suite, and a production build locally. M0 criteria 1–4 were verified **locally**: both mailboxes completed OAuth, test email arrived, a reply was detected with the correct thread, and a bounce was detected. M1 is merged to `main` but not yet verified in a browser or on production. **M2 is implemented in the working tree but uncommitted and not browser- or production-verified**; its list-scoped CRUD, search, tags, and pagination passed local automated checks, a direct PostgREST smoke test, and a cleaned-up 5,000-row timing run. The rest of M3–M8 is unimplemented: there are no templates, sequences UI, `/api/cron/tick`, sending engine, inbox, engagement, finder, AI personalization, tracking pixel, or opt-out endpoint; polling does not yet write events, update enrollments, or touch suppression. The deployment topology above describes the target; production has not been verified against this code. See `project_status.md` for the milestone state and next actions.
