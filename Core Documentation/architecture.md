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
| Web UI | Next.js 16 App Router, React 19, Tailwind v4 (Turbopack), shadcn/ui, TanStack Table v8, TipTap | The M1 app shell (collapsible left nav, sub-page column, placeholder routes), M2's list-scoped People and Companies screens with a leading selection checkbox and bulk-action bar, M3's Templates list and TipTap email composer, M4's Settings pages (mailboxes, suppression, defaults), and the temporary `/spike` console. M5–M8 feature screens are planned. |
| Route handlers | Next.js server (single Vercel deployment) | Authoritative owner checks (`requireOwner`/`getOwner`), Zod validation, service-role DB writes, orchestration of external APIs. `proxy.ts` is an optimistic gate, not the authorization boundary. |
| Audience API | Next.js handlers under `app/api/{folders,lists,leads,companies,tags}/**`, plus `/api/{leads,companies}/bulk` | Owner-gated CRUD for folders, lists, memberships, leads, companies, and tags; selection actions (delete, add to lists, remove from lists) over up to 100 ids; shared Zod schemas, `apiOwnerGate()`, `json`/`apiError` with `no-store`, and `DataError` mapping |
| Audience repositories | `lib/supabase/{folders,lists,leads,companies,tags}.ts`, `lib/{lists,leads,companies}/**` | Pure tree/search/status/tag logic and list-scoped paginated queries; hydrates memberships and derived sending status |
| Template API and renderer | `app/api/templates/**`, `lib/supabase/templates.ts`, `lib/templates/**` | Owner-gated template CRUD and a stateless preview endpoint; one pure `{{attribute|fallback}}` renderer shared by the preview API and the future sequence preview; batched open-rate hydration through `sequence_steps → messages → events` |
| Database | Supabase Postgres with RLS | All durable state: queue, enrollments, events, cache, suppression |
| Auth | Supabase Auth (email + password), M1 | Session issuance through `proxy.ts` and the server Supabase client; single-owner `OWNER_EMAIL` allowlist; `app_owner` + `is_owner()` enforce owner-only RLS reads. The M0 spike gate remains alongside it temporarily. |
| App shell | Client components under `components/app-shell/` | Collapsible left nav, sub-page column, mobile drawer, Settings pinned at the bottom, owner email and sign-out |
| Scheduler | Supabase `pg_cron` + `pg_net` | `POST /api/cron/tick` every minute (M4) and `POST /api/cron/poll` every five minutes (M0, upgraded in M4 to write events/enrollments/suppression) |
| Crypto | `lib/crypto/*` | AES-256-GCM refresh-token envelope, lazily parsed key, HMAC spike-gate token |
| Gmail adapter | Google OAuth 2.0 + Gmail API through `lib/gmail/*` | OAuth exchange/refresh, MIME construction, send, profile, `history.list`, metadata, classification and spike matching |
| M0 spike routes | Next.js Node-runtime handlers under `app/api/mailboxes/**`, `app/api/spike/**`, and `app/api/cron/poll/**` | Connect/callback, gate unlock, MIME send, history check, forced token refresh, and the automatic `CRON_SECRET`-authenticated poll; force-dynamic with `no-store` responses |
| Finder | Hunter Email Finder (swappable provider) — planned for M7 | Email lookup, cached in `found_emails` |
| AI | DeepSeek + Tavily — planned for M8 | Research → draft → humanize; Finder bios |
| Tracking | Public token-keyed endpoints — open pixel implemented (M4); opt-out link deferred to M5 | Open pixel events; opt-out/suppression link |

## Interaction flows

Flows 1–7 below describe the target behavior. M1 authentication and the app shell exist (flow 0), M2 leads and companies exist (flow 0.2), M3 templates exist (flow 0.3), M4 implements the sending tick (flow 2), the poll's event/enrollment/suppression application (flow 3), and the open pixel (flow 5), and the spike-level part of flow 3 (mailbox history polling that records replies and bounces on `spike_sends`) exists. Sequence launch (flow 1), manual Inbox replies (flow 4), the opt-out page, Finder, and AI personalization do not exist.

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

1. `GET /leads` (People) and `GET /leads/companies` are server pages behind `requireOwner()`. Each loads its list tree (`getListTree(type)`), resolves `?list_id` to a real list (or the first list, or an empty state), then reads one page of rows from `lib/supabase/{leads,companies}.ts`; a client `CanonicalListUrl` writes a missing or stale `list_id` into the address bar with `history.replaceState`, so there is no server redirect round trip. A malformed page value or over-long search falls back field by field rather than failing the page.
2. The client workspace portals its list panel (folders, lists, unfiled group) into the section sub-nav through `SidebarSlot` / `SidebarSlotProvider` (`components/app-shell/sidebar-slot.tsx`), so folders and lists sit directly under the People/Companies segmented control and the table gets the full content width. On mobile the panel is behind a "Lists" disclosure in the same column. The page content is a TanStack Table with fixed newest-first pagination and a debounced `SearchInput`; text cells are click-to-edit through `EditableCell`, which PATCHes one field and then refreshes the server page. Search and paging update the URL (`router.replace`/`router.push`) and re-render the server page. Both Leads routes are prefetched from the segmented control and kept in the client router cache for 30s (`experimental.staleTimes`); mutations call `router.refresh()`. A folder's color is the user-selected `folders.color` when set and a deterministic id hash otherwise; the folder actions menu sends `PATCH /api/folders/:id` with `{ color }` (`null` clears it), and folder groups animate open/closed with a `grid-template-rows` transition. Name cells also show a circular initials avatar whose pastel tone is hashed from the record id (`lib/contacts/avatar.ts`); the header shows the folder name (or the page name when the list is unfiled) and the list as `folder / list`, with search and the Add action in one compact row; each sidebar list row shows its member count, computed from a single per-type membership scan in `getListTree`.
3. Mutations use the M2 APIs: folders and lists POST/PATCH/DELETE; list membership POST/DELETE; leads POST/PATCH/DELETE; companies POST/PATCH/DELETE; tags GET/POST and company tag POST/DELETE. Company tags are edited inline: the Custom tags cell opens a popover with a search-or-create field that applies and removes tags immediately (`CompanyTagsCell`), so there is no tags dialog or selection-toolbar action. Forms validate with the same Zod schemas as the handlers, then call `router.refresh()` (or navigate to the affected list) to re-read server data.
4. Lead rows are hydrated with every `list_ids` membership (batched query) and a `sending_status` derived from the latest enrollment (`lib/leads/status.ts`), never stored on `leads`. Company rows are hydrated with their tags and all `list_ids`, because the list-filtered join alone does not reveal other memberships.
5. Search is a sanitized ILIKE across fixed column lists (`LEAD_SEARCH_COLUMNS` / `COMPANY_SEARCH_COLUMNS`), escaping LIKE and PostgREST metacharacters; pagination is `created_at desc, id desc` so pages never overlap.

### 0.3 Templates (M3)

1. `GET /sequences/templates` is a server page behind `requireOwner()`. `listTemplates()` reads templates ordered by `name, id` and attaches an open rate to each row. The page renders a relaxed list separated by gray horizontal rules (no column rules), with **Email template** and **Created** titles above the rows: a large name, the subject on one truncated line, the created date in a fixed-width column, and a chevron; the whole row is a link to the editor, and Delete lives on the edit page.
2. Open rates come from four batched queries (each `.in()` chunks ids at 100 and pages past the 1,000-row response cap): templates → `sequence_steps(template_id)` → `messages(step_id, status='sent')` → `events(message_id, type='open')`. `lib/templates/open-rate.ts` counts distinct sent messages and marks those with at least one open; `probable_proxy` opens count, and a step's `subject_override`/`body_override` still attributes to its `template_id`. `rate` is `null` when nothing was sent. Nothing sends until M4, and the list does not display the rate yet.
3. "Add template" links to `/sequences/templates/new`; each row links to `/sequences/templates/[id]`. Both are server pages behind `requireOwner()` that render the client `TemplateEditor` (the edit page loads the template first).
4. The editor is one email composer, not separate fields: a name input above a TipTap card with a subject row, a formatting toolbar (bold/italic/underline/lists/link/image/undo/redo), a rich HTML body, and an **Insert attribute** popover that lists each of the six attributes with an optional fallback field and inserts `{{attribute|fallback}}`. Links and images are inserted by URL. There is no preview by Ben's direction; the sequence wizard will render against a lead and flag unresolved attributes in M5.
5. The body is stored as HTML. `lib/templates/body.ts` decides whether it has content (text or an image), and `POST /api/templates/preview` still exercises `lib/templates/render.ts` — `indexOf` scanning, six-attribute resolution with name derivation, first-pipe fallbacks, empty text for unresolved tokens, and `missing_value` / `unknown_attribute` reporting.
6. Saves POST/PATCH the shared schema's payload, then navigate to the list and refresh it; deletes go through `DELETE /api/templates/:id` from the edit page's Delete action. A template referenced by a `sequence_steps` row fails the FK and returns 409 `template_in_use`.

### 1. Sequence launch

1. UI submits the wizard's audience snapshot, step content, and settings.
2. Route handler creates `enrollments` (status `active`) and one `messages` row per enrollment for step 0, with `scheduled_at` inside the sequence window.
3. Steps become immutable; the sequence moves from `draft` to `active` and records `launched_at`.

### 2. Send tick (`/api/cron/tick`, every minute)

Implemented in M4 (`app/api/cron/tick/route.ts`, `lib/engine/**`).

1. Authenticate with `Authorization: Bearer $CRON_SECRET` (constant-time compare).
2. Reconcile up to five rows stuck in `sending` for over ten minutes: look each up in Gmail Sent by RFC 822 Message-ID; found → mark sent and advance; not found → increment attempts; at three → `failed` (`send_unconfirmed`), cancel remaining, stop the enrollment. Never resend.
3. Claim exactly one due message through `claim_due_message()` (one transaction): active enrollment/sequence/mailbox, `scheduled_at`, `next_attempt_at`, mailbox gap, ISO weekday and end-exclusive sequence-timezone window (Mon–Fri), and the per-mailbox daily cap in `settings.timezone`. Lock `messages` and `mailboxes` with `SKIP LOCKED`, set `status='sending'`, `attempts+1`, `claimed_at`, generate the RFC 822 id, and push `next_send_not_before` forward by a random gap.
4. Preflight immediately before send: enrollment still active; suppression by email and domain; the latest sent thread re-checked in Gmail for reply/bounce/unsubscribe (`classifyMessage`); recipient shape.
5. Render from the step override or template with `renderEmail`: attribute values HTML-escaped, subject single-line/capped, plain-text derived from the HTML, tracking pixel appended when `PIXEL_BASE_URL` is set. The opt-out line and `/u` page are deferred to M5.
6. Fetch an access token (`getMailboxAccess`), build `multipart/alternative` MIME, and send (`sendMessage`, which never retries).
7. Persist `gmail_message_id`, `thread_id`, `sent_at`, and rendered snapshots; then set `current_step`, schedule the next step at that step's `days_after_previous` moved into the window, or mark the enrollment `completed`.
8. Failure policy: 429 retried at +60s and +300s (three attempts total); network/timeout, 408, and 5xx are ambiguous and reconciled by RFC 822 (never resent); sender-side 4xx → `failed`, remaining cancelled, enrollment `stopped`, no suppression (the poll supplies bounce suppression); revoked/undecryptable token → mailbox `paused` and the message requeued without consuming an attempt; ambiguous → one RFC 822 reconciliation, otherwise the row stays `sending`.

### 3. Reply and bounce poll (`/api/cron/poll`, every 5 minutes)

**M4 status:** steps 1–4 are implemented for every active mailbox. The poll writes `events`, updates enrollments, adds suppression, cancels remaining steps, and still records the M0 `spike_sends` evidence until the day-8 sign-off. Step 5's full-sync fallback for active enrollments remains M6 work.

1. For each active mailbox, call `history.list` from the stored `history_id`.
2. Match new messages to recent sent messages/enrollments (thread id → threading headers → sender email → failed-recipient email → snippet → normalized subject), ignoring our own mail and auto-replies.
3. Classify: reply, bounce (mailer-daemon), or unsubscribe/stop by keyword.
4. Write `events` (deduped by `source_message_id`), update enrollments (`replied`/`bounced`/`stopped`), add suppression where required, cancel remaining `scheduled` messages, advance `history_id`.
5. On an expired history ID (404), fall back to a full recent-thread sync for active enrollments.

### 4. Manual reply from Inbox

1. UI requests the thread live from Gmail (`GET /api/inbox/threads/:threadId`).
2. `POST .../reply` sends from the original mailbox in the same thread, preserving subject and setting `threadId`, `In-Reply-To`, and `References`.
3. Record in `manual_replies` (no pixel, no opt-out, no daily-cap contribution). A failure keeps the draft and surfaces an error.

### 5. Open pixel and opt-out

- `GET /api/t/o/[token]` (public, `.png` suffix stripped) always returns a 1×1 GIF, records an `open` event for a matching `tracking_token`, flags `probable_proxy` (prefetch/preview purpose, known proxy user agent, or a fetch within 15 seconds of send), skips requests carrying an owner session cookie, and never writes on `HEAD`.
- The opt-out link/page (`GET /u/[token]` → suppression) and the `include_optout` line are deferred to M5 by Ben's direction; reply-text “stop”/“unsubscribe” is the current unsubscribe path.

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

Audience membership is `lead_list_members` and `company_list_members`. Deleting a list cascades only its membership rows; a lead or company that belonged only to that list remains in its table but is unreachable from the list-scoped UI until it is added to another list. `lists.type` keeps the two audiences separate, and `folders.type` keeps folders from crossing them. Templates join to sends only through `sequence_steps.template_id` (there is no `template_id` on `messages`), and `sequence_steps.template_id` has no `on delete` action, so a referenced template cannot be deleted. `leads` has no website column and no company link.

Notable constraints:

- `one_active_enrollment_per_lead` — partial unique index on `enrollments(lead_id) where status='active'`.
- `messages_due` — partial index on `scheduled_at where status='scheduled'`.
- `found_emails_lookup` — unique on `(lower(full_name), lower(domain), provider)`.
- `leads.email` is `citext` and globally unique.
- M2 support indexes — `lead_list_members(list_id, lead_id)`, `company_list_members(list_id, company_id)`, `lists(folder_id)`, `company_tags(tag_id)`, unique `tags(lower(name))`, and `leads`/`companies` `(created_at desc, id desc)` — in migration `20261115140000_m2_indexes.sql` (additive; no table, RLS, or grant changes).
- M3 adds no migration. Open-rate indexes were deferred until M4.
- M4's additive migration (`20261115190000_m4_sending_engine.sql`) adds `messages.mailbox_id/to_email/rendered_body/rendered_body_text/claimed_at/reconcile_attempts`, `events.source_message_id`, a tracking-token default, the claim/cap/open indexes, unique `events(source_message_id)` and suppression keys, and `claim_due_message()` (service-role only). It also opens the open-rate indexes deferred from M3. A follow-up migration (`20261115200000_m4_engine_hardening.sql`) adds `messages.after_send_pending` + its index and a unique `(enrollment_id, step_id)` index for idempotent next-step creation; **applied to the linked project on 2026-11-15** with Ben's approval.

## Security boundaries

| Boundary | Control |
|---|---|
| Browser → app (M1) | Supabase session; `proxy.ts` performs an optimistic redirect/401 and `app/(app)/layout.tsx` performs the authoritative `getUser()` + `OWNER_EMAIL` check. No signup route; the email allowlist is a second gate. |
| Browser → M2 audience APIs | Every method calls `apiOwnerGate()` (owner session) before any read or write; the handler uses the service-role client; `authenticated` remains SELECT-only under RLS. |
| Browser → M3 template APIs | The same `apiOwnerGate()` gate on every template method; the preview endpoint is stateless, performs no DB access, and escapes rendered output as React text (never `dangerouslySetInnerHTML`). |
| Browser → M0 spike routes (temporary) | M1 adds the owner session. The HMAC-signed `gatherer_spike` cookie derived from `CRON_SECRET` remains the second layer: 12-hour expiry, constant-time key comparison at unlock, in-process 5/minute rate limit. |
| Google OAuth callback | State nonce in the `gatherer_oauth_state` cookie, httpOnly, `SameSite=Lax`, path `/api/mailboxes`, 10-minute expiry; every callback response clears it |
| Browser → database | `authenticated` role has **SELECT only**; RLS policies call `is_owner()`. The M1 hardening migration revokes write privileges that Supabase default privileges may have granted. |
| Server → database | Service-role key, server-only; every mutation re-checks the owner because RLS does not apply |
| Supabase scheduler → Vercel | `/api/cron/poll` and `/api/cron/tick` require `Authorization: Bearer $CRON_SECRET` with a constant-time compare |
| Recipient → app (M4 pixel; opt-out M5) | Token-keyed public pixel now, opt-out endpoint later; no data leakage |
| Secrets at rest | Gmail refresh tokens AES-256-GCM with AAD `gatherer:refresh-token:v1`; key in env and never rotated after first connect |
| Secrets in transit to the browser | `GET /api/mailboxes` serializes an explicit public shape; `refresh_token_enc` never leaves the server |
| Third-party | Hunter, DeepSeek, Tavily keys server-only |

## Deployment topology

- **Vercel:** one Next.js deployment, production branch `main`; app routes, cron endpoints, pixel, and opt-out all served from the same origin. M1, M2, and M3 are merged and verified on the deployed app (2026-11-15); M4 is merged and verified on production for the non-send criteria (2026-11-15); M0 remains merged but in progress pending its production mailbox round trip and day-8 token check.
- **Supabase:** hosted Postgres + Auth + scheduler; migrations applied only via `supabase/migrations/`. Local development and the deployed app share the same linked project, so they read and write the same `mailboxes` rows.
- **Google Cloud:** OAuth client with exact redirect URIs for both environments: `http://localhost:3000/api/mailboxes/callback` and the production callback. Each environment sets `GOOGLE_REDIRECT_URI` to its own value.
- **Env:** every variable from `.env.example` must exist in Vercel production.
- **Demo (planned, final step):** a separate Vercel project with `DEMO_MODE`, fictional fixtures, and no production database or secrets. Sending, mailboxes, cron, pixel, and opt-out are disabled, and visitor input is per-browser only. See [`docs/reference/demo-site.md`](docs/reference/demo-site.md).

## Failure and recovery

| Failure | Response |
|---|---|
| Crash after claim, before/after send (M4 design) | Rows in `sending` >10 min reconciled by Gmail Sent search on `rfc822_message_id` before retry |
| Crash between `spike_sends` insert and Gmail call (M0) | The row stays `sending`; nothing retries it automatically, and M0 has no reconciliation sweep |
| Gmail send succeeds, `spike_sends` update fails (M0) | Route returns 200 with `persisted: false` and the Gmail ids; the UI warns never to resend |
| 429 from Gmail | Retried at +60s then +300s (three attempts total); network/timeout, 408, and 5xx are reconciled by RFC 822 rather than retried |
| Sender-side 4xx on send | Message `failed`, remaining cancelled, enrollment `stopped`; no bounce/suppression (the poll's DSN path handles undeliverable addresses) |
| Permanent bad address | `failed` message, `bounced` enrollment, remaining steps cancelled (M4) |
| Revoked/expired token or `invalid_grant` on refresh | Mailbox set to `paused`; the UI shows Reconnect; send/check return `mailbox_not_active` |
| Token decryption failure (`TOKEN_ENCRYPTION_KEY` changed or envelope corrupt) | `TokenCipherError`; mailbox set to `paused`; token-status returns 409 `token_unreadable` |
| Expired Gmail history ID (404 or `invalidArgument` naming `startHistoryId`) | Cursor reset from a fresh profile `historyId`, then an `in:anywhere newer_than:2d` sweep (up to 100 messages) |
| Tavily/DeepSeek unavailable (M8) | Bio omitted; personalization falls back to template |

## Remaining gaps

The app, the Gmail adapter, the temporary M0 spike routes, `POST /api/cron/poll` and `/api/cron/tick`, the M1 auth/shell layer, M2 leads/companies, M3 templates, and M4's sending engine, poll application, open pixel, and Settings exist and pass lint, typecheck, the unit suite, and a production build locally. M0 criteria 1–4 were verified **locally**: both mailboxes completed OAuth, test email arrived, a reply was detected with the correct thread, and a bounce was detected. **M1, M2, and M3 are complete: all criteria were verified on the deployed Vercel app on 2026-11-15**, including a cleaned-up 5,000-row pagination/search run for M2 and authenticated 25/25 template and 8/8 inline-tag runs for M3. **M4 is merged and verified on production for the non-send criteria** (claim RPC, seeded engine checks against the production database, poll helpers, pixel, Settings, DB constraint); its live send, stop-on-reply, bounce, and retry criteria are deferred to M5 by Ben's direction. The opt-out page and the rest of M5–M8 are unimplemented: there is no sequences UI, inbox, engagement, finder, or AI personalization. See `project_status.md` for the milestone state and next actions.
