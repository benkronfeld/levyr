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
| Web UI | Next.js 16 App Router, React 19, Tailwind v4 (Turbopack), shadcn/ui, TanStack Table v8, TipTap | The M1 app shell (collapsible left nav, sub-page column, placeholder routes), M2's list-scoped People and Companies screens with a leading selection checkbox and bulk-action bar, M3's Templates list and TipTap email composer, M4's Settings pages (mailboxes, suppression, defaults), M5's all-sequences table, four-stage wizard, sequence detail page, and the public `/u/[token]` opt-out page, and the temporary `/spike` console. M6's Inbox and Engagement screens are implemented; M7–M9 are planned (M9 adds the Settings Health page). |
| Route handlers | Next.js server (single Vercel deployment) | Authoritative owner checks (`requireOwner`/`getOwner`), Zod validation, service-role DB writes, orchestration of external APIs. `proxy.ts` is an optimistic gate, not the authorization boundary. |
| Audience API | Next.js handlers under `app/api/{folders,lists,leads,companies,tags}/**`, plus `/api/{leads,companies}/bulk` | Owner-gated CRUD for folders, lists, memberships, leads, companies, and tags; selection actions (delete, add to lists, remove from lists) over up to 100 ids; shared Zod schemas, `apiOwnerGate()`, `json`/`apiError` with `no-store`, and `DataError` mapping |
| Audience repositories | `lib/supabase/{folders,lists,leads,companies,tags}.ts`, `lib/{lists,leads,companies}/**` | Pure tree/search/status/tag logic and list-scoped paginated queries; hydrates memberships and derived sending status |
| Template API and renderer | `app/api/templates/**`, `lib/supabase/templates.ts`, `lib/templates/**` | Owner-gated template CRUD and a stateless preview endpoint; one pure `{{attribute|fallback}}` renderer shared by the preview API and the future sequence preview; batched open-rate hydration through `sequence_steps → messages → events` |
| Sequence API and wizard | `app/api/sequences/**`, `lib/supabase/sequences.ts`, `lib/sequences/**`, `components/sequences/**` | Owner-gated draft CRUD, step replacement, launch, pause/resume, audience classification, preview, and metrics; the four-stage wizard; pure audience/state/metrics/step modules; launch/step replacement go through service-role-only RPCs; per-recipient preview edits are stored in `sequence_step_overrides` and coalesced by the claim at send time |
| Database | Supabase Postgres with RLS | All durable state: queue, enrollments, events, cache, suppression |
| Auth | Supabase Auth (email + password), M1 | Session issuance through `proxy.ts` and the server Supabase client; single-owner `OWNER_EMAIL` allowlist; `app_owner` + `is_owner()` enforce owner-only RLS reads. The M0 spike gate remains alongside it temporarily. |
| App shell | Client components under `components/app-shell/` | Collapsible left nav, sub-page column, mobile drawer, Settings pinned at the bottom, owner email and sign-out |
| Scheduler | Supabase `pg_cron` + `pg_net` | `POST /api/cron/tick` every minute (M4) and `POST /api/cron/poll` every five minutes (M0, upgraded in M4 to write events/enrollments/suppression) |
| Reliability and health (M9, planned) | Planned `cron_runs`, `app_errors`, and `recovery_actions` tables; Settings Health page; optional owner webhook | Job heartbeats and stale-job detection, queue/error/invariant visibility, deduplicated independent alerts, and audit-logged recovery that never resends. Not built; see [`docs/reference/reliability.md`](docs/reference/reliability.md). |
| Crypto | `lib/crypto/*` | AES-256-GCM refresh-token envelope, lazily parsed key, HMAC spike-gate token |
| Gmail adapter | Google OAuth 2.0 + Gmail API through `lib/gmail/*` | OAuth exchange/refresh, MIME construction, send, profile, `history.list`, metadata, classification and spike matching |
| M0 spike routes | Next.js Node-runtime handlers under `app/api/mailboxes/**`, `app/api/spike/**`, and `app/api/cron/poll/**` | Connect/callback, gate unlock, MIME send, history check, forced token refresh, and the automatic `CRON_SECRET`-authenticated poll; force-dynamic with `no-store` responses |
| Finder | Hunter Email Finder (swappable provider) — planned for M7 | Email lookup, cached in `found_emails`; LinkedIn Import lead / Import company prefills |
| AI | DeepSeek + Tavily — planned for M8 | Research → draft → humanize; Finder bios; LinkedIn import field extraction |
| Tracking | Public token-keyed endpoints — open pixel (M4) and opt-out page (M5) | Open pixel events; token-keyed opt-out page that adds suppression, stops the enrollment, and cancels remaining steps |

## Interaction flows

Flows 1–7 below describe the target behavior. M1 authentication and the app shell exist (flow 0), M2 leads and companies exist (flow 0.2), M3 templates exist (flow 0.3), M4 implements the sending tick (flow 2), the poll's event/enrollment/suppression application (flow 3), and the open pixel (flow 5), and M5 implements sequence launch and the sequences UI (flow 1) plus the opt-out page (flow 5). The spike-level part of flow 3 (mailbox history polling that records replies and bounces on `spike_sends`) also exists. M6 implements the Inbox and Engagement (flow 4). Finder, LinkedIn import, and AI personalization do not exist, and flow 8 (health, invariants, and recovery) is the planned M9 design.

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
3. Mutations use the M2 APIs: folders and lists POST/PATCH/DELETE; list membership POST/DELETE; leads POST/PATCH/DELETE; companies POST/PATCH/DELETE; tags GET/POST, `PATCH /api/tags/:id` for a tag's color, and POST/DELETE for `company_tags`. Tags are edited inline on the Companies table: the Custom tags cell opens the `TagsCell` popover with a search-or-create field that applies and removes tags immediately, and each applied tag has a "…" menu that stores a palette color from the folder/list palette (`tags.color`; null uses the same id-hash fallback as folders). There is no tags dialog or selection-toolbar action, and the People table has no tag column. Forms validate with the same Zod schemas as the handlers, then call `router.refresh()` (or navigate to the affected list) to re-read server data.
4. Lead rows are hydrated with every `list_ids` membership (batched query) and a `sending_status` derived from the latest enrollment (`lib/leads/status.ts`), never stored on `leads`. Company rows are hydrated with their tags and all `list_ids`, because the list-filtered join alone does not reveal other memberships.
5. Search is a sanitized ILIKE across fixed column lists (`LEAD_SEARCH_COLUMNS` / `COMPANY_SEARCH_COLUMNS`), escaping LIKE and PostgREST metacharacters; pagination is `created_at desc, id desc` so pages never overlap.

### 0.3 Templates (M3)

1. `GET /sequences/templates` is a server page behind `requireOwner()`. `listTemplates()` reads templates ordered newest first (`created_at desc nulls last, id desc`) and attaches an open rate to each row, so a template just created appears at the top. The page renders a relaxed list separated by gray horizontal rules (no column rules), with **Email template** and **Created** titles above the rows: a large name and one truncated secondary line — the subject, or the body's visible text when the template has no subject — the created date in a fixed-width column, and a chevron; the whole row is a link to the editor, and Delete lives on the edit page.
2. Open rates come from four batched queries (each `.in()` chunks ids at 100 and pages past the 1,000-row response cap): templates → `sequence_steps(template_id)` → `messages(step_id, status='sent')` → `events(message_id, type='open')`. `lib/templates/open-rate.ts` counts distinct sent messages and marks those with at least one open; `probable_proxy` opens count, and a step's `subject_override`/`body_override` still attributes to its `template_id`. `rate` is `null` when nothing was sent. Nothing sends until M4, and the list does not display the rate yet.
3. "Add template" links to `/sequences/templates/new`; each row links to `/sequences/templates/[id]`. Both are server pages behind `requireOwner()` that render the client `TemplateEditor` (the edit page loads the template first).
4. The editor is one email composer, not separate fields: a name input above a TipTap card with an optional subject row (blank stores NULL, for templates used on follow-ups), a formatting toolbar (bold/italic/underline/lists/link/image/undo/redo), a rich HTML body, and an **Insert attribute** popover that lists each of the six attributes with an optional fallback field and inserts `{{attribute|fallback}}`. Links and images are inserted by URL. There is no preview by Ben's direction; the sequence wizard will render against a lead and flag unresolved attributes in M5.
5. The body is stored as HTML. `lib/templates/body.ts` decides whether it has content (text or an image), and `POST /api/templates/preview` still exercises `lib/templates/render.ts` — `indexOf` scanning, six-attribute resolution with name derivation, first-pipe fallbacks, empty text for unresolved tokens, and `missing_value` / `unknown_attribute` reporting.
6. Saves POST/PATCH the shared schema's payload, then navigate to the list and refresh it; deletes go through `DELETE /api/templates/:id` from the edit page's Delete action. A template referenced by a `sequence_steps` row fails the FK and returns 409 `template_in_use`.

### 0.4 Sequences (M5)

1. `GET /sequences` is a server page behind `requireOwner()`. `listSequencesWithMetrics()` loads every sequence (newest first) and, in batched 100-id/1,000-row hops, walks `enrollments → messages(scheduled|sent) → events(open)` and `events(reply)`; `lib/sequences/metrics.ts` aggregates scheduled/sent/open counts and reply counts over distinct enrollments with a sent message. It also loads `sequence_steps` and every scheduled/sent message to build the Progression bar: one segment per step, each filled by the share of that section's emails that have been sent (`sent / (sent + scheduled)`). When every created message has been sent the bar is full and the row reads **Finished**; a stored `completed` row also reads Finished, and a step-less draft shows “—”. The table has Name, Status (Draft/Active/Finished — paused is surfaced on the detail page instead), Progression, Created, Performance (four icons with scheduled, sent, open-rate, and reply-rate values), and Actions; the client table paginates in memory and the Actions menu opens, edits drafts, pauses/resumes active sequences, and deletes drafts. `lib/sequences/state.ts` still derives Current state (`Not started`, `Next follow-up in N days`, `Paused`, `Stalled`, `Finished`) for the detail page.
2. `GET /sequences/new` renders the four-stage client wizard (Audience → Email content → Preview → Settings). Stage 1 requires a name, at least one chosen lead list, and at least one selected lead; the name is edited in the wizard header. A **Choose list** popup (grouped by folder, searchable, with member counts) sets the list whose people render in the same table shape as `/leads` — avatar/name, email, company, job title, and an Audience column — with the same search, pagination, and row checkboxes. `POST /api/sequences/audience` is stateless: it classifies that one list (suppression email/domain, active enrollment, latest sent message inside 30 days) through `lib/sequences/audience.ts`. Included and Warned rows are selectable; Blocked and Suppressed rows have disabled checkboxes and show their reason. Selection starts empty and only grows on an explicit click; switching lists keeps selections made in other lists, so the audience can span several lists, and the visited lists plus the explicit lead ids are persisted on the draft.
3. Continuing stage 1 `POST /api/sequences` creates the draft and persists the list and lead snapshots in `sequences.audience_list_ids` / `audience_lead_ids`; later visits PATCH the same draft. Stage 2 edits steps (template or custom composer, days after previous) and `PUT /api/sequences/:id/steps` replaces them through `replace_sequence_steps()`, which locks the row, requires `draft`, validates positions/templates, and swaps the rows in one transaction. Stage 3 (`POST /api/sequences/:id/preview`) re-classifies the explicit lead snapshot and renders up to 25 leads × 10 steps (150 renders) through the M4 renderer, flagging unresolved attributes; each card is an editable composer, and clicking the subject or body saves a per-recipient override through `PUT /api/sequences/:id/overrides` (draft only, keyed by step position and lead), which the claim coalesces over the step at send time.
4. Stage 4 collects the mailbox, weekday window, times, timezone, and the opt-out toggle, then `POST /api/sequences/:id/launch`. The route re-classifies the snapshot, schedules the first send with `nextValidSendTime`, and calls `launch_sequence()` (below).
5. The sequence detail page (`GET /sequences/[id]`) shows the overview, steps, performance, and pause/resume/delete actions; `/sequences/[id]/edit` renders the wizard for drafts and a locked notice for launched sequences. Settings and step writes on a launched sequence return 409 `sequence_not_draft`.
6. `POST /api/sequences/:id/pause|resume` set or clear `sequences.paused_at`. The claim RPC ignores a paused sequence, and preflight re-checks the sequence state after a claim and requeues the message without consuming an attempt if it paused in between.

### 1. Sequence launch

Implemented in M5 (`app/api/sequences/[id]/launch/route.ts`, `launch_sequence()` in migration `20261116090000_m5_sequences.sql`).

1. The wizard submits the audience snapshot, the saved steps, and the settings.
2. The route rejects a non-draft sequence, a missing step, or an audience with no eligible leads; eligible leads are the included and warned buckets. Suppressed and blocked leads are never enrolled, and blocked ids are merged into the launch summary.
3. `launch_sequence()` locks the sequence, requires `draft`, an active mailbox, a step 0 with a subject source (a step-0 template with no subject and no step override is rejected by the repository before the call), inserts `enrollments` (status `active`, `current_step` 0) only for leads without an active enrollment (`ON CONFLICT` on the partial unique index); creates exactly one step-0 `messages` row per newly active enrollment with the requested `scheduled_at`; and flips the sequence to `active` with `launched_at`. If every requested lead was skipped as already active, it raises `no_eligible_leads` and the whole call rolls back, so the sequence stays a draft. The caller passes `nextValidSendTime`, so the first send lands inside the window.
4. Steps and settings become immutable; the RPCs require `draft` and the APIs map that to 409 with clear copy.

### 2. Send tick (`/api/cron/tick`, every minute)

Implemented in M4 (`app/api/cron/tick/route.ts`, `lib/engine/**`).

1. Authenticate with `Authorization: Bearer $CRON_SECRET` (constant-time compare).
2. Reconcile up to five rows stuck in `sending` for over ten minutes: look each up in Gmail Sent by RFC 822 Message-ID; found → mark sent and advance; not found → increment attempts; at three → `failed` (`send_unconfirmed`), cancel remaining, stop the enrollment. Never resend.
3. Claim exactly one due message through `claim_due_message()` (one transaction): active enrollment/sequence/mailbox, `scheduled_at`, `next_attempt_at`, mailbox gap, ISO send day (any of the sequence's selected 1–7, weekends included) and end-exclusive sequence-timezone window, and the per-mailbox daily cap in `settings.timezone`. Lock `messages` and `mailboxes` with `SKIP LOCKED`, set `status='sending'`, `attempts+1`, `claimed_at`, generate the RFC 822 id, and push `next_send_not_before` forward by a random gap.
4. Preflight immediately before send: enrollment still active; sequence still active and unpaused (requeue otherwise); suppression by email and domain; the latest sent thread re-checked in Gmail for reply/bounce/unsubscribe (`classifyMessage`); recipient shape.
5. Render from the step override or template with `renderEmail`: attribute values HTML-escaped, subject single-line/capped, plain-text derived from the HTML, tracking pixel appended when `PIXEL_BASE_URL` is set, and — when the sequence has `include_optout` on — an unsubscribe footer linking to `/u/<tracking_token>` in both parts. A **follow-up with no subject of its own** (a custom follow-up, or a step on a template with no subject) replies in the enrollment's latest sent thread: `lib/engine/thread.ts` picks the plan, the render reuses that email's subject, and the send passes its `threadId` plus RFC 822 `In-Reply-To`/`References`. A step with its own subject, and every opener, starts a new thread.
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

### 4. Inbox and Engagement (M6)

**M6 status:** implemented. Detail: [`docs/reference/inbox-engagement.md`](docs/reference/inbox-engagement.md).

- **Inbox list:** `GET /api/inbox[?sequence_id=]` reads `events(type='reply')` — the rows the poll already wrote — joined through `messages` (thread id, mailbox, `to_email`) and `enrollments → sequences + leads`. Newest first; rows that cannot open a conversation or name a sender are skipped.
- **Thread view:** `GET /api/inbox/threads/:threadId` resolves the stored `messages` row for that thread (mailbox, enrollment, subject/recipient fallbacks), fetches `threads.get?format=full`, and extracts bodies with the pure `lib/gmail/body.ts` (first `text/html`, else `text/plain`). Each message is marked `isOwn` from the `SENT` label or the mailbox address set.
- **Reply:** `POST .../reply` anchors on the last human inbound message (`lib/inbox/reply.ts`, skipping mailer-daemon/postmaster and auto-submitted messages and preferring `Reply-To`), checks suppression on the recipient, builds a multipart/alternative MIME message (authored HTML + a structured plain-text alternative) with `threadId`, `In-Reply-To`, `References` and one `Re: `, sends from the mailbox that sent the original, and records `manual_replies` with the browser's `client_token` (a repeated POST returns the recorded result and never resends; a definite failure can retry with the same token, and an unconfirmed send returns `reply_unknown` after thread/search reconciliation). No pixel, no opt-out footer, no daily-cap contribution, and no `messages`/`enrollments` write. An ambiguous Gmail failure is reconciled from the thread first, then the RFC 822 search; if it cannot be confirmed it is recorded `unknown` and returns `reply_unknown`, never `failed`; a post-send bookkeeping failure is swallowed so the composer cannot invite a duplicate reply.
- **Sequence detail tabs:** `app/(app)/sequences/[id]/(detail)/` is a route group whose `layout.tsx` renders the shared header and tab bar, with Overview (`page.tsx`, including the step timeline), Performance, and Engagement as real routes; the draft editor stays outside the group.
- **Engagement:** the tab loads every `enrollment` of the sequence (name from `leads`, email falling back to `messages.to_email`) plus that sequence's `open` and `reply` events, and reduces them with the pure `lib/engagement/aggregate.ts` into one row per contact (replied, only opened, or not engaged; opens, proxy opens, last activity). `GET /api/engagement?sequence_id=` exposes the engaged-only aggregation (one row per enrollment with at least one open or reply) over JSON; the tab's every-contact view is server-rendered.
- **Rendering:** email HTML goes into a sandboxed `<iframe srcdoc>` with `allow-same-origin allow-popups` (never `allow-scripts`) and a `default-src 'none'` CSP; remote images and scripts never load.

### 5. Open pixel and opt-out

- `GET /api/t/o/[token]` (public, `.png` suffix stripped) always returns a 1×1 GIF, records an `open` event for a matching `tracking_token`, flags `probable_proxy` (prefetch/preview purpose, known proxy user agent, or a fetch within 15 seconds of send), skips requests carrying an owner session cookie, and never writes on `HEAD`.
- `GET /u/[token]` (public, no session) resolves the same token to one **sent** message. The page never unsubscribes on load: a button posts the bound Server Action, which re-resolves the token server-side, adds the recipient's email to `suppression` (reason `unsubscribe`), records one `unsubscribe` event deduped by `source_message_id = optout:<message id>`, stops the enrollment unless it is already `stopped`/`completed`, and cancels its remaining scheduled steps. The page then revalidates and redirects to itself, rendering “You are unsubscribed.” Invalid, unknown, or unsent tokens all render the same not-valid message.

### 6. Finder lookup

1. Check `found_emails` by normalized (name, domain, provider). Hit = no credit spent.
2. Miss → call the provider adapter, store the result regardless of status.
3. Return only `valid` / `accept_all`; other statuses stay stored but hidden.
4. For a shown result, generate (or return cached) a three-sentence bio via Tavily → DeepSeek. Bio failure is non-fatal.
5. "Add to list" is the only path from Finder into `leads`.

### 7. AI personalization

Lead context → Tavily search → DeepSeek draft → humanize pass → return draft + source URLs. Nothing is persisted or sent until Ben confirms. Empty search degrades to the plain template.

### 8. Health, invariants, and recovery (M9, planned)

Not built. Planned design is in [`docs/reference/reliability.md`](docs/reference/reliability.md).

1. Every tick and poll run writes a `cron_runs` row at start and finish (outcome, counters, safe error). A start without a finish marks a hung run; missing recent runs mark a stopped job.
2. A Settings **Health** page reads `cron_runs`, the queue tables, `app_errors`, and the latest invariant check, and shows last success/failure per job, due/overdue/stuck/failed counts, unresolved errors, and mailbox/backup status. Each figure links to the affected records.
3. Operational failures are deduplicated into `app_errors`; alerts go out through a channel that does not depend on the failed component (an optional owner webhook), at most once per dedupe key until acknowledged, and never contain secrets or email content.
4. A periodic SQL invariant check reports suppressed recipients, active enrollments for replied/bounced leads, duplicate sends, overdue scheduled rows, stalled enrollments, and stuck `sending`/`after_send_pending` rows. It reports; it does not repair.
5. Recovery actions (reconcile before requeue, reset a stuck row, re-run the poll, reconnect a mailbox, reactivate a stopped enrollment) require the owner session, refuse to resend, and write `recovery_actions` audit rows.
6. Backup retention is confirmed and one restore is rehearsed into a scratch database; the runbook documents the steps.

## Persistence overview

| Group | Tables |
|---|---|
| Sending | `mailboxes`, `templates`, `sequences`, `sequence_steps` |
| Audience | `folders`, `lists`, `leads`, `lead_list_members`, `lead_tags`, `companies`, `tags`, `company_tags`, `company_list_members` |
| Engine | `enrollments`, `messages`, `events`, `manual_replies`, `suppression` |
| Finder | `found_emails` |
| Config / identity | `settings` (single row, `id = 1`), `app_owner` |
| Reliability (M9, planned) | `cron_runs`, `app_errors`, `recovery_actions` — no schema exists yet |
| Temporary (M0) | `spike_sends`; `mailboxes.token_issued_at` is an additive column |

`spike_sends` exists only so the M0 console can match replies and bounces to the email that produced them across serverless restarts. It is owner-only under RLS with a SELECT grant to `authenticated`, and is folded into `messages` or dropped when M4 lands. `mailboxes.token_issued_at` is not in spec §2.3; it records when the current refresh token was stored so the day-8 check can report its age. Reconnecting a mailbox refreshes it.

Key relationships: `sequences.mailbox_id → mailboxes`; `sequence_steps.sequence_id → sequences`; `enrollments(sequence_id, lead_id)`; `messages.enrollment_id → enrollments`, `messages.step_id → sequence_steps`; `events.message_id/enrollment_id`; `manual_replies.enrollment_id` nullable.

Composer attachments are objects, not rows: `20261118150000_email_attachments_bucket.sql` (applied to the linked project on 2026-11-18) creates the public `email-attachments` Storage bucket (10 MB, PNG/JPEG/GIF/WebP/PDF). `POST /api/uploads` is owner-gated and issues one signed upload URL for a random path; the browser uploads with the public anon key, and the resulting public URL is inserted into the email body. No service-role key reaches the browser.

Audience membership is `lead_list_members` and `company_list_members`. Deleting a list cascades only its membership rows; a lead or company that belonged only to that list remains in its table but is unreachable from the list-scoped UI until it is added to another list. `lists.type` keeps the two audiences separate, and `folders.type` keeps folders from crossing them. Templates join to sends only through `sequence_steps.template_id` (there is no `template_id` on `messages`), and `sequence_steps.template_id` has no `on delete` action, so a referenced template cannot be deleted. `leads` has no website column and no company link.

Notable constraints:

- `one_active_enrollment_per_lead` is a partial unique index (`enrollments (lead_id) where status = 'active'`), so a contact can be in only one active sequence. `20261118200000_parallel_active_enrollments.sql` dropped it for a day; `20261118230000_restore_single_active_enrollment.sql` recreates it and restores the skip-already-active `launch_sequence()`.
- `guard_lead_delete` (`20261119100000`) is a BEFORE DELETE trigger on `leads`: it raises `lead_in_enrollments` while the lead has an enrollment in a non-completed sequence or appears in a non-completed sequence's `audience_lead_ids`, and passes otherwise. `enrollments.lead_id` is nullable with `on delete set null`, so deleting a contact from a completed sequence keeps that sequence's enrollments, messages, events, and metrics.
- `messages_due` — partial index on `scheduled_at where status='scheduled'`.
- `found_emails_lookup` — unique on `(lower(full_name), lower(domain), provider)`.
- `leads.email` is `citext` and globally unique.
- M2 support indexes — `lead_list_members(list_id, lead_id)`, `company_list_members(list_id, company_id)`, `lists(folder_id)`, `company_tags(tag_id)`, unique `tags(lower(name))`, and `leads`/`companies` `(created_at desc, id desc)` — in migration `20261115140000_m2_indexes.sql` (additive; no table, RLS, or grant changes).
- M3 adds no migration. Open-rate indexes were deferred until M4.
- M4's additive migration (`20261115190000_m4_sending_engine.sql`) adds `messages.mailbox_id/to_email/rendered_body/rendered_body_text/claimed_at/reconcile_attempts`, `events.source_message_id`, a tracking-token default, the claim/cap/open indexes, unique `events(source_message_id)` and suppression keys, and `claim_due_message()` (service-role only). It also opens the open-rate indexes deferred from M3. A follow-up migration (`20261115200000_m4_engine_hardening.sql`) adds `messages.after_send_pending` + its index and a unique `(enrollment_id, step_id)` index for idempotent next-step creation; **applied to the linked project on 2026-11-15** with Ben's approval.
- M5's additive migration (`20261116090000_m5_sequences.sql`) adds `sequences.paused_at`, `audience_list_ids`, and `audience_lead_ids`; metrics/audience indexes on `enrollments`, `messages`, and reply `events`; a replaced `claim_due_message()` with the `s.paused_at is null` predicate; and service-role-only `replace_sequence_steps(uuid, jsonb)` and `launch_sequence(uuid, uuid[], timestamptz)`. **Applied to the linked project on 2026-11-15.**
- M5's per-recipient override migrations (`20261116120000_m5_recipient_overrides.sql` and `20261116140000_m5_recipient_override_claim.sql`) add `sequence_step_overrides` (owner-selectable, SELECT-only grant) and replace `claim_due_message()` so `coalesce(override, step override)` drives the send. **Applied to the linked project on 2026-11-16.**
- `20261118210000_tag_colors_and_lead_tags.sql` adds nullable `tags.color` with a palette check and the `lead_tags` join table (owner-selectable, SELECT-only grant) plus a `lead_tags(tag_id)` index. **Applied to the linked project on 2026-11-18.** The People tags column and lead-tag API were removed the same day; `lead_tags` remains in place but no code reads or writes it.
- The other 2026-11-18 migrations: `20261118120000`/`20261118130000` (nullable folder/list/member positions and the reorder RPCs), `20261118140000_m5_thread_followups.sql` (blank custom follow-up subject in `replace_sequence_steps()`), `20261118150000_email_attachments_bucket.sql` (public `email-attachments` bucket), `20261118200000_parallel_active_enrollments.sql` (drops the unique index and replaces `launch_sequence()`; reverted by `20261118230000_restore_single_active_enrollment.sql`), and `20261118220000_templates_optional_subject.sql` (drops the subject NOT NULL and rejects blank strings; follow-up templates may omit the subject). **All applied to the linked project on 2026-11-18, including the restore migration.** `20261118240000_settings_send_window.sql` adds `settings.default_window_days`/`default_window_start`/`default_window_end` for the Settings > Defaults send window, `20261118250000_remap_step_overrides.sql` adds the service-role `remap_sequence_step_overrides()` used when wizard steps are removed, and `20261118260000_launch_requires_enrollments.sql` makes `launch_sequence()` raise `no_eligible_leads` (rolling back) when a race leaves it with no enrollments. **All applied to the linked project on 2026-11-18.** `20261119000000_atomic_step_replace.sql` replaces `replace_sequence_steps(uuid, jsonb)` with `(uuid, jsonb, int[], int)` so the step swap, override remap, and trailing cleanup run in one transaction; **applied 2026-11-19.** `20261119010000_step_save_idempotency.sql` adds `sequences.last_step_save_id` and a `p_step_save_id` parameter so the remap runs once per batch of unsaved edits even when the step count is unchanged; **applied 2026-11-19.**

## Security boundaries

| Boundary | Control |
|---|---|
| Browser → app (M1) | Supabase session; `proxy.ts` performs an optimistic redirect/401 and `app/(app)/layout.tsx` performs the authoritative `getUser()` + `OWNER_EMAIL` check. No signup route; the email allowlist is a second gate. |
| Browser → M2 audience APIs | Every method calls `apiOwnerGate()` (owner session) before any read or write; the handler uses the service-role client; `authenticated` remains SELECT-only under RLS. |
| Browser → M3 template APIs | The same `apiOwnerGate()` gate on every template method; the preview endpoint is stateless, performs no DB access, and escapes rendered output as React text (never `dangerouslySetInnerHTML`). |
| Browser → M5 sequence APIs | `apiOwnerGate()` on every sequence method; launch and step replacement go through service-role-only RPCs that lock the row and require `draft`; draft-only PATCH/DELETE repeat the status check. |
| Recipient → opt-out page (M5) | Token-keyed and public; the page exposes only the recipient's own address and the enrollment it belongs to, unsubscribes only on an explicit POST, re-resolves the token server-side, and is idempotent |
| Browser → M0 spike routes (temporary) | M1 adds the owner session. The HMAC-signed `gatherer_spike` cookie derived from `CRON_SECRET` remains the second layer: 12-hour expiry, constant-time key comparison at unlock, in-process 5/minute rate limit. |
| Google OAuth callback | State nonce in the `gatherer_oauth_state` cookie, httpOnly, `SameSite=Lax`, path `/api/mailboxes`, 10-minute expiry; every callback response clears it |
| Browser → database | `authenticated` role has **SELECT only**; RLS policies call `is_owner()`. The M1 hardening migration revokes write privileges that Supabase default privileges may have granted. |
| Server → database | Service-role key, server-only; every mutation re-checks the owner because RLS does not apply |
| Supabase scheduler → Vercel | `/api/cron/poll` and `/api/cron/tick` require `Authorization: Bearer $CRON_SECRET` with a constant-time compare |
| Recipient → app (pixel) | Token-keyed public pixel; no data leakage beyond the 1×1 GIF |
| Secrets at rest | Gmail refresh tokens AES-256-GCM with AAD `gatherer:refresh-token:v1`; key in env and never rotated after first connect |
| Secrets in transit to the browser | `GET /api/mailboxes` serializes an explicit public shape; `refresh_token_enc` never leaves the server |
| Third-party | Hunter, DeepSeek, Tavily keys server-only |

## Deployment topology

- **Vercel:** one Next.js deployment, production branch `main`; app routes, cron endpoints, pixel, and opt-out all served from the same origin. M1, M2, and M3 are merged and verified on the deployed app (2026-11-15); M4 is merged and verified on production for the non-send criteria (2026-11-15); M0 remains merged but in progress pending its production mailbox round trip and day-8 token check.
- **Supabase:** hosted Postgres + Auth + scheduler; migrations applied only via `supabase/migrations/`. Local development and the deployed app share the same linked project, so they read and write the same `mailboxes` rows.
- **Google Cloud:** OAuth client with exact redirect URIs for both environments: `http://localhost:3000/api/mailboxes/callback` and the production callback. Each environment sets `GOOGLE_REDIRECT_URI` to its own value.
- **Env:** every variable from `.env.example` must exist in Vercel production.
- **Reliability (planned, M9):** heartbeats, the Health page, and invariant checks ride the existing deployment and database. Alerts use an optional owner webhook so they do not depend on Gmail or the sending path. See [`docs/reference/reliability.md`](docs/reference/reliability.md).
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
| Tick stops firing (job disabled, URL or secret changed) | No in-app detection before M9; M9 adds a stale-heartbeat banner and an independent alert (planned) |
| Poll stops or lags, so replies go unrecorded | No in-app detection before M9; M9 adds heartbeat/cursor checks and invariant findings (planned) |
| Sequence stalls (no next message, stuck `sending`, stuck `after_send_pending`) | Only visible by inspecting SQL before M9; M9 surfaces queue state on the Health page (planned) |
| Duplicate send slips past the unique index | M9's invariant check reports any duplicate; reconciliation still prevents the resend (planned) |
| Database lost or corrupted | M9 confirms backup retention and rehearses a restore into a scratch database (planned) |

## Remaining gaps

The app, the Gmail adapter, the temporary M0 spike routes, `POST /api/cron/poll` and `/api/cron/tick`, the M1 auth/shell layer, M2 leads/companies, M3 templates, M4's sending engine, poll application, open pixel, and Settings, and M5's sequences UI, launch, metrics, pause/resume, and opt-out page exist and pass lint, typecheck, the unit suite, and a production build locally. M0 criteria 1–4 were verified **locally**: both mailboxes completed OAuth, test email arrived, a reply was detected with the correct thread, and a bounce was detected. **M1, M2, and M3 are complete: all criteria were verified on the deployed Vercel app on 2026-11-15**, including a cleaned-up 5,000-row pagination/search run for M2 and authenticated 25/25 template and 8/8 inline-tag runs for M3. **M4 is merged and verified on production for the non-send criteria** (claim RPC, seeded engine checks against the production database, poll helpers, pixel, Settings, DB constraint); its live send, stop-on-reply, bounce, and retry criteria are deferred to M5's live run. **M5 is implemented locally**: the all-sequences table, four-stage wizard, launch/pause/resume, preview, and opt-out page passed an authenticated local run (one test sequence, launched then paused, then removed with zero residue); it is not yet deployed or production-verified, and the live 3-step send run is pending. The rest of M5–M9 is unimplemented: there is no inbox, engagement, finder, AI personalization, or reliability layer. M9 (heartbeats, Health page, error log, invariant checks, alerts, safe recovery, restore rehearsal, runbook) is defined in spec §1.6 and [`docs/reference/reliability.md`](docs/reference/reliability.md) and sits between M8 and the demo site. See `project_status.md` for the milestone state and next actions.
