# Architecture

> **Purpose:** Detail the system design and how components interact.
>
> **Scope:** Runtime components, request and data flows, persistence, scheduling, security boundaries, deployment topology, and external integrations. Product requirements live in `levyr-project-specs.md`; milestone tracking lives in `project_status.md`; deep dives on individual complex flows live in `docs/reference/` and are indexed in `reference_docs.md`.
>
> **Maintenance:** Update this file whenever a component is added or removed, a boundary moves, or a data flow changes. Keep it descriptive of the system as built, not as planned — note planned pieces explicitly as such.

## Constraints that shape the design

- **Single user, private.** One Supabase Auth account (Ben). No signup, no teams, no roles. Levyr is not being released publicly; the only public surface planned beyond today's is a separate demo deployment.
- **Vercel free cron runs once a day**, so scheduling cannot live on Vercel. Supabase `pg_cron` + `pg_net` own it and call back into Vercel.
- **Postgres is the queue.** There is no external job runner or message broker. Claiming, retries, gaps, and limits are all expressed in SQL and table state.
- **Never double-send.** The claim path plus crash reconciliation are designed around this invariant.
- **Provider boundaries** — the finder vendor (won.dev) sits behind an interface; Gmail, DeepSeek, and Tavily are called through small server-side adapters. From V1.1 (M18) in-app calls go through one engine interface (DeepSeek, background work only), and agentic work can also come in through Levyr's own MCP server from Ben's Claude and ChatGPT (no API keys).

## Component map

| Component | Technology | Responsibility |
|---|---|---|
| Web UI | Next.js 16 App Router, React 19, Tailwind v4 (Turbopack), shadcn/ui, TanStack Table v8, TipTap | The public static landing page at `/` (`components/landing/**`), the M1 app shell (fixed icon-only left nav, sub-page column, placeholder routes), M2's list-scoped People and Companies screens with a leading selection checkbox and bulk-action bar, M3's Templates list and TipTap email composer, M4's Settings pages (mailboxes, suppression, defaults), M5's all-sequences table, four-stage wizard, sequence detail page, and the public `/u/[token]` opt-out page, and the temporary `/spike` console. M6's Inbox and Engagement screens are implemented; M7 adds Add lead enrichment (a name plus a company domain or LinkedIn profile URL) and the enriched Add company dialog; M17 is planned (it adds the Settings Health page). |
| Route handlers | Next.js server (single Vercel deployment) | Authoritative owner checks (`requireOwner`/`getOwner`), Zod validation, service-role DB writes, orchestration of external APIs. `proxy.ts` is an optimistic gate, not the authorization boundary. |
| Audience API | Next.js handlers under `app/api/{folders,lists,leads,companies,tags}/**`, plus `/api/{leads,companies}/bulk` | Owner-gated CRUD for folders, lists, memberships, leads, companies, and tags; selection actions (delete, and one `set_lists` edit that adds the checked lists and removes the unchecked ones) over up to 100 ids; shared Zod schemas, `apiOwnerGate()`, `json`/`apiError` with `no-store`, and `DataError` mapping |
| Audience repositories | `lib/supabase/{folders,lists,leads,companies,tags}.ts`, `lib/{lists,leads,companies}/**` | Pure tree/search/status/tag logic and list-scoped paginated queries; hydrates memberships and derived sending status |
| Template API and renderer | `app/api/templates/**`, `lib/supabase/templates.ts`, `lib/templates/**` | Owner-gated template CRUD, a complete-order reorder endpoint (`POST /api/templates/reorder` → `reorder_templates`), and a stateless preview endpoint; one pure `{{attribute|fallback}}` renderer shared by the preview API and the future sequence preview; batched open-rate hydration through `sequence_steps → messages → events` |
| Sequence API and wizard | `app/api/sequences/**`, `lib/supabase/sequences.ts`, `lib/sequences/**`, `components/sequences/**` | Owner-gated draft CRUD, step replacement, launch, pause/resume, audience classification, preview, and metrics; the four-stage wizard; pure audience/state/metrics/step modules; launch/step replacement go through service-role-only RPCs; per-recipient preview edits are stored in `sequence_step_overrides` and coalesced by the claim at send time |
| Database | Supabase Postgres with RLS | All durable state: queue, enrollments, events, cache, suppression |
| Auth | Supabase Auth (email + password), M1 | Session issuance through `proxy.ts` and the server Supabase client; single-owner `OWNER_EMAIL` allowlist; `app_owner` + `is_owner()` enforce owner-only RLS reads. The M0 spike gate remains alongside it temporarily. |
| App shell | Client components under `components/app-shell/` | Permanently condensed icon-only 64px left nav (Levyr lever mark, labels via tooltip), sub-page column, expanded mobile drawer with the Levyr lockup, Settings pinned at the bottom, owner email and sign-out |
| Scheduler | Supabase `pg_cron` + `pg_net` | `POST /api/cron/tick` every minute (M4) and `POST /api/cron/poll` every five minutes (M0, upgraded in M4 to write events/enrollments/suppression) |
| Reliability and health (M17, built, not deployed) | `cron_runs`, `app_errors`, `recovery_actions`; `lib/health`, `lib/recovery`; Settings Health page; email alerts | Job heartbeats, queue/error/invariant visibility, deduplicated alerts, and audit-logged recovery that never resends; see [`docs/reference/reliability.md`](docs/reference/reliability.md). |
| Crypto | `lib/crypto/*` | AES-256-GCM refresh-token envelope, lazily parsed key, HMAC spike-gate token |
| Gmail adapter | Google OAuth 2.0 + Gmail API through `lib/gmail/*` | OAuth exchange/refresh, MIME construction, send, profile, `history.list`, metadata, classification and spike matching |
| M0 spike routes | Next.js Node-runtime handlers under `app/api/mailboxes/**`, `app/api/spike/**`, and `app/api/cron/poll/**` | Connect/callback, gate unlock, MIME send, history check, forced token refresh, and the automatic `CRON_SECRET`-authenticated poll; force-dynamic with `no-store` responses |
| Email finding | won.dev behind `EmailFinderProvider` (`lib/finder/provider.ts`; Hunter adapter kept in `hunter.ts`) — M7 | Lookups are cached in `found_emails` (only `valid`/`accept_all` used) and called from the Add lead and LinkedIn import services, which also run the grounded Tavily → DeepSeek extraction. Reached from People → Add lead; there is no standalone Finder page or dialog. See [`docs/reference/finder.md`](docs/reference/finder.md). |
| Contact profiles | Shared People/Companies profile card (`components/common/contact-profile-dialog.tsx`) — M7 follow-up | A name click opens a read-first card; a missing bio is generated on click through the shared `lib/bio/**` pipeline and cached on the lead or company. See [`docs/reference/contact-profiles.md`](docs/reference/contact-profiles.md). |
| AI (changing in M18) | DeepSeek + Tavily — M7 adapters | One-shot Tavily searches and DeepSeek calls (AI SDK 7) for Add lead enrichment and profile bios, LinkedIn import extraction, and table autofill |
| Usage (M11, built, not deployed) | `lib/usage/`, `lib/supabase/api-usage.ts`, `app/(app)/settings/usage/` | Each paid adapter calls `recordUsage()` after a request it sent; the feature comes from `withUsageFeature()` (AsyncLocalStorage) at the service entry points. Recording is awaited with a 2 s timeout and never fails the feature. Rows go to `api_usage`; Settings > Usage reads them through `api_usage_summary()`. No prompt or content is stored. |
| Tracking | Public token-keyed open pixel (M4) | Open pixel events |
| MCP server (V1.1, M18, built, not deployed) | `app/api/mcp`, `app/api/oauth/**`, `/.well-known/oauth-*`, `app/oauth/consent`, `lib/mcp/**` | Remote MCP over HTTP with OAuth for Claude and ChatGPT. The chatbox's tool set (`lib/chat/`) only; hashed tokens in `mcp_grants`; calls logged in `agent_activity` and `api_usage`. See flow 8 and `docs/reference/mcp.md`. |
| Connections and model picker (V1.1, M18, built, not deployed) | Settings > Profile (AI connections) and a connect pop-up; Dashboard chatbox picker; `lib/ai/engine.ts` | Picker: Claude Sonnet 5.5 (default), ChatGPT 6.2 Sol. Its pop-up shows Connected or Connect on each, and both hand a request to the connected client; tool calls are listed as Agent activity. An unconnected choice gets an automatic chat message advising to connect; a failure says "AI connection failed." In-app calls go through the engine (DeepSeek underneath). |
| Usage bar (V1.1, M19, built, not deployed) | `GET /api/usage/month`, `lib/usage/month{,-service}.ts`, `lib/finder/wondev-account.ts`, `components/app-shell/usage-bar.tsx` | Calendar-month won.dev usage in the account pop-up: `api_usage` spend (provider `wondev`) against the monthly budget, else spend plus won.dev's remaining balance; the demo reads its search count from `GET /api/demo/credit` |
| Loading screen (V1.1, M20, built, not deployed or verified) | `components/splash-screen.tsx` in `app/(app)/layout.tsx`, pure `lib/splash/timing.ts` | Shown on every full document load of the app and demo, 4 s minimum, 10 s maximum, no cookie gating |
| Two-day health checks (V1.1, M21, built, not deployed or verified) | `lib/health/two-day/**`, `health_check_results`, `POST /api/cron/healthcheck`, `GET /api/demo/health` | Scheduled app and demo checks; see flow 9 |
| Location formatter (V1.1, M23, built, not deployed) | `lib/location/format.ts` (pure) | One template for every generated Location value; used by add, find, autofill, company build and the demo |
| Search input (V1.1, M24, planned) | `components/common/search-input.tsx` | Local input state, transition-based URL update, never unmounted while loading |
| Profile photo editor (V1.1, M25, built, not deployed) | `components/profile/photo-editor.tsx`, pure `lib/account/photo-crop.ts`, `lib/supabase/profile-photo.ts`, `/api/profile/photo` | Round-preview crop with drag and zoom; original and crop settings stored |

## Interaction flows

Flows 1–7 below describe the target behavior. M1 authentication and the app shell exist (flow 0), M2 leads and companies exist (flow 0.2), M3 templates exist (flow 0.3), M4 implements the sending tick (flow 2), the poll's event/enrollment/suppression application (flow 3), and the open pixel (flow 5), and M5 implements sequence launch and the sequences UI (flow 1) plus the opt-out page (flow 5). The spike-level part of flow 3 (mailbox history polling that records replies and bounces on `spike_sends`) also exists. M6 implements the Inbox and Engagement (flow 4). M7 implements lead enrichment in Add lead (flow 6). Flow 7 (health, invariants, and recovery, the planned M17 design) does not exist.

### 0. Authentication and app shell (M1)

1. `GET /login` renders the single-account email + password form. The `signIn` Server Action validates with the shared Zod schema, calls `signInWithPassword` through the server Supabase client, rejects a non-owner account, and redirects to a validated `next` path or `/leads`.
2. `proxy.ts` (Next 16 Proxy, Node runtime) refreshes the Supabase session cookies on every non-static request and ends any session signed in more than 12 hours ago (`lib/auth/session.ts`; `getOwner()` applies the same check). It leaves `/` (the static public landing page), `/login`, `/api/cron/*`, `/api/mailboxes/callback`, and future recipient endpoints public; returns JSON 401 for other APIs; and redirects other pages to `/login?next=...`.
3. `app/(app)/layout.tsx` calls `requireOwner()` (`auth.getUser()` plus the `OWNER_EMAIL` allowlist) before rendering the shell. Every mutating route handler and Server Action re-checks the owner because service-role writes bypass RLS.
4. The shell renders the collapsible left nav, the section sub-page column, and the section pages (M2 fills Leads; the rest remain placeholders until later milestones); Settings is pinned at the bottom and sign-out clears the session.

### 0.1 M0 Gmail spike (temporary)

The spike is a throwaway console that proves OAuth, send, reply detection, bounce detection, and token survival before feature work. Full detail is in [`docs/reference/gmail-oauth.md`](docs/reference/gmail-oauth.md).

1. Ben opens `/spike` and unlocks it with `CRON_SECRET`. The unlock route compares the key in constant time and sets an HMAC-signed `gatherer_spike` cookie (12 hours). Every M0 route except the unlock route and the OAuth callback rejects requests without a valid cookie.
2. `GET /api/mailboxes/connect` redirects to Google with the `gmail.send` + `gmail.readonly` scopes (required) plus `userinfo.profile` (optional, for the account photo), `access_type=offline`, and a state nonce stored in the `gatherer_oauth_state` cookie (path `/api/mailboxes`, 10 minutes).
3. `GET /api/mailboxes/callback` verifies the state, exchanges the code, requires a refresh token and both scopes, reads `users.getProfile` for the address and initial `historyId`, encrypts the refresh token, and upserts the mailbox. Reconnecting preserves `daily_cap`, `created_at`, `next_send_not_before`, and an existing `history_id`.
4. `POST /api/spike/send` builds the MIME message locally with a generated RFC 822 `Message-ID`, records a `spike_sends` row with status `sending` **before** calling Gmail, sends, then marks the row `sent`. A send that succeeds but fails to persist returns 200 with `persisted: false` and is never retried automatically.
5. `GET /api/spike/check` walks `history.list` from the stored cursor, fetches metadata, classifies each message (own → bounce → unsubscribe → reply → ignore), matches replies and bounces to spike sends, and records reply/bounce timestamps. The cursor advances by compare-and-swap. An expired cursor (404) is reset from the profile and followed by an `in:anywhere newer_than:2d` sweep.
6. `POST /api/spike/token-status` forces a refresh and reports the token age so the day-8 check can be run.
7. Automatic polling: Supabase `pg_cron` calls `POST /api/cron/poll` every five minutes with `Authorization: Bearer $CRON_SECRET` (constant-time check). It runs the same mailbox check as `/api/spike/check` for every active mailbox, up to 50 new messages each, and records replies and bounces on `spike_sends`. The `/spike` page refreshes itself every minute, so no manual click is needed; "Check now" is only for an immediate result.

### 0.2 Leads and Companies (M2)

1. `GET /leads` (People) and `GET /leads/companies` are server pages behind `requireOwner()`. Each loads its list tree (`getListTree(type)`), resolves `?list_id` to a real list (or the first list, or an empty state), then reads one page of rows from `lib/supabase/{leads,companies}.ts`; a client `CanonicalListUrl` writes a missing or stale `list_id` into the address bar with `history.replaceState`, so there is no server redirect round trip. A malformed page value or over-long search falls back field by field rather than failing the page.
2. The client workspace portals its list panel (folders, lists, unfiled group) into the section sub-nav through `SidebarSlot` / `SidebarSlotProvider` (`components/app-shell/sidebar-slot.tsx`), so folders and lists sit directly under the People/Companies segmented control and the table gets the full content width. On mobile the panel is behind a "Lists" disclosure in the same column. The page content is a TanStack Table with fixed newest-first pagination and a debounced `SearchInput`; text cells are click-to-edit through `EditableCell`, which PATCHes one field and then refreshes the server page. Search and paging update the URL (`router.replace`/`router.push`) and re-render the server page. Both Leads routes are prefetched from the segmented control and kept in the client router cache for 30s (`experimental.staleTimes`); mutations call `router.refresh()`. A folder's color is the user-selected `folders.color` when set and a deterministic id hash otherwise; the folder actions menu sends `PATCH /api/folders/:id` with `{ color }` (`null` clears it), and folder groups animate open/closed with a `grid-template-rows` transition. Name cells also show a circular contact badge: a company's discovered website icon (`companies.logo_url`) or otherwise initials whose pastel tone is hashed from the record id (`components/common/contact-avatar.tsx`, `lib/contacts/avatar.ts`; `lib/companies/logo.ts` and `logo-service.ts` discover and store the company icon); the header shows the folder name (or the page name when the list is unfiled) and the list as `folder / list`, with search and the Add action in one compact row; each sidebar list row shows its member count, computed from a single per-type membership scan in `getListTree`.
3. Mutations use the M2 APIs: folders and lists POST/PATCH/DELETE; list membership POST/DELETE; leads POST/PATCH/DELETE; companies POST/PATCH/DELETE; tags GET/POST, `PATCH /api/tags/:id` for a tag's color, and POST/DELETE for `company_tags`. Tags are edited inline on the Companies table: the Custom tags cell opens the `TagsCell` popover with a search-or-create field that applies and removes tags immediately, and each applied tag has a "…" menu that stores a palette color from the folder/list palette (`tags.color`; null uses the same id-hash fallback as folders). There is no tags dialog or selection-toolbar action, and the People table has no tag column. Forms validate with the same Zod schemas as the handlers, then call `router.refresh()` (or navigate to the affected list) to re-read server data.
4. Lead rows are hydrated with every `list_ids` membership (batched query) and a `sending_status` derived from the latest enrollment (`lib/leads/status.ts`), never stored on `leads`. Company rows are hydrated with their tags and all `list_ids`, because the list-filtered join alone does not reveal other memberships.
5. Search is a sanitized ILIKE across fixed column lists (`LEAD_SEARCH_COLUMNS` / `COMPANY_SEARCH_COLUMNS`), escaping LIKE and PostgREST metacharacters; pagination is `created_at desc, id desc` so pages never overlap.

### 0.3 Templates (M3)

1. `GET /sequences/templates` is a server page behind `requireOwner()`. `listTemplates()` reads templates in the Templates-page order — `position asc nulls last, created_at desc nulls last, id desc` — so a template just created is placed directly below the first row and the first row remains the default template (the sequence wizard pre-selects it). The page renders a relaxed list separated by gray horizontal rules (no column rules), with **Email template** and **Created** titles above the rows: a large name and one truncated secondary line — the subject, or the body's visible text when the template has no subject — the created date in a fixed-width column, a Default badge on the first row, and a chevron; the whole row is a link to the editor, and Delete lives on the edit page. Dragging a row rewrites the whole order through `POST /api/templates/reorder` (the shared `useRowReorder` hook: live preview order, FLIP slide, floating row copy), and the first row takes the Default badge.
2. Open rates come from four batched queries (each `.in()` chunks ids at 100 and pages past the 1,000-row response cap): templates → `sequence_steps(template_id)` → `messages(step_id, status='sent')` → `events(message_id, type='open')`. `lib/templates/open-rate.ts` counts distinct sent messages and marks those with at least one open; `probable_proxy` opens count, and a step's `subject_override`/`body_override` still attributes to its `template_id`. `rate` is `null` when nothing was sent. Nothing sends until M4, and the list does not display the rate yet.
3. "Add template" links to `/sequences/templates/new`; each row links to `/sequences/templates/[id]`. Both are server pages behind `requireOwner()` that render the client `TemplateEditor` (the edit page loads the template first).
4. The editor is one email composer, not separate fields: a name input above a TipTap card with an optional subject row (blank stores NULL, for templates used on follow-ups), a formatting toolbar (bold/italic/underline/lists/link/image/undo/redo), a rich HTML body, and an **Insert attribute** popover that lists each of the six attributes with an optional fallback field and inserts `{{attribute|fallback}}`. Links and images are inserted by URL. There is no preview by Ben's direction; the sequence wizard will render against a lead and flag unresolved attributes in M5.
5. The body is stored as HTML. `lib/templates/body.ts` decides whether it has content (text or an image), and `POST /api/templates/preview` still exercises `lib/templates/render.ts` — `indexOf` scanning, six-attribute resolution with name derivation, first-pipe fallbacks, empty text for unresolved tokens, and `missing_value` / `unknown_attribute` reporting.
6. Saves POST/PATCH the shared schema's payload, then navigate to the list and refresh it; deletes go through `DELETE /api/templates/:id` from the edit page's Delete action. A template referenced by a `sequence_steps` row fails the FK and returns 409 `template_in_use`.

### 0.4 Sequences (M5)

1. `GET /sequences` is a server page behind `requireOwner()`. `listSequencesWithMetrics()` loads every sequence (newest first) and, in batched 100-id/1,000-row hops, walks `enrollments → messages(scheduled|sent) → events(open)` and `events(reply)`; `lib/sequences/metrics.ts` aggregates scheduled/sent/open counts and reply counts over distinct enrollments with a sent message. It also loads `sequence_steps` and every scheduled/sent message to build the Progression bar: one segment per step, each filled by the share of that section's emails that have been sent (`sent / (sent + scheduled)`). When every created message has been sent the bar is full and the row reads **Finished**; a stored `completed` row also reads Finished, and a step-less draft shows “—”. The table has Name, Status (Draft/Active/Finished — paused is surfaced on the detail page instead), Progression, Created, Performance (four icons with scheduled, sent, open-rate, and reply-rate values), and Actions; the client table paginates in memory and the Actions menu opens, edits drafts, pauses/resumes active sequences, and deletes drafts. `lib/sequences/state.ts` still derives Current state (`Not started`, `Next follow-up in N days`, `Paused`, `Stalled`, `Finished`) for the detail page.
2. `GET /sequences/new` renders the four-stage client wizard (Audience → Email content → Preview → Settings). Stage 1 requires a name, at least one chosen lead list, and at least one selected lead; the name is edited in the wizard header. A **Choose list** popup (grouped by folder, searchable, with member counts) sets the list whose people render in the same table shape as `/leads` — avatar/name, email, company, job title, and an Audience column — with the same search, pagination, and row checkboxes. `POST /api/sequences/audience` is stateless: it classifies that one list (suppression email/domain, active enrollment, latest sent message inside 30 days) through `lib/sequences/audience.ts`. Included and Warned rows are selectable; Blocked and Suppressed rows have disabled checkboxes and show their reason. Selection starts empty and only grows on an explicit click; switching lists keeps selections made in other lists, so the audience can span several lists, and the visited lists plus the explicit lead ids are persisted on the draft.
3. Continuing stage 1 `POST /api/sequences` creates the draft and persists the list and lead snapshots in `sequences.audience_list_ids` / `audience_lead_ids`; later visits PATCH the same draft. Stage 2 edits steps (template or custom composer, days after previous) and `PUT /api/sequences/:id/steps` replaces them through `replace_sequence_steps()`, which locks the row, requires `draft`, validates positions/templates, and swaps the rows in one transaction. Stage 3 (`POST /api/sequences/:id/preview`) re-classifies the explicit lead snapshot and renders up to 25 leads × 10 steps (150 renders) through the M4 renderer, flagging unresolved attributes; each card is an editable composer, and clicking the subject or body saves a per-recipient override through `PUT /api/sequences/:id/overrides` (draft only, keyed by step position and lead), which the claim coalesces over the step at send time.
4. Stage 4 collects the mailbox, weekday window, times, timezone, then `POST /api/sequences/:id/launch`. The route re-classifies the snapshot, schedules the first send with `nextValidSendTime`, and calls `launch_sequence()` (below).
5. The sequence detail page (`GET /sequences/[id]`) shows the overview, steps, performance, and pause/resume/delete actions; `/sequences/[id]/edit` renders the wizard for drafts and a locked notice for launched sequences. Settings and step writes on a launched sequence return 409 `sequence_not_draft`.
6. `POST /api/sequences/:id/pause|resume` set or clear `sequences.paused_at`. The claim RPC ignores a paused sequence, and preflight re-checks the sequence state after a claim and requeues the message without consuming an attempt if it paused in between.

### 0.5 Queue and sequence totals (M10)

- `GET /sequences` also shows totals across all sequences: active, scheduled, sent, open rate, reply rate, and sent today. Rates come from summed counts; "sent today" counts from midnight in `settings.timezone`.
- `GET /sequences/[id]/engagement` (a signal's Engagement tab, which holds the queue since the Queue page was removed, 2026-12-31) is a server page behind `requireOwner()`. `listQueue()` only reads: every `scheduled`, `sending`, and `failed` message, with its recipient, sequence, step, mailbox, and due time. `describeQueueState()` (pure) labels each row Upcoming, Due, Held, Blocked, Sending, or Failed with a reason. It restates the claim's conditions and the recipient checks, so it can drift if the claim changes; it cannot foresee preflight's live Gmail reply check. Each row is judged alone, so several can read Due although a tick claims one. A follow-up has no row until the previous step sends.

### 0.6 Company links and profile popups (M16)

- A click on a person's or company's name opens a popup that fetches `GET /api/{leads,companies}/:id/profile`: linked company or people, lists, record details, and outreach history derived from enrollments, messages, and events.
- `PUT /api/leads/:id/company` writes only `leads.company_id`. A name match is suggested when exactly one company record matches, and is linked only on a click.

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
5. Render from the step override or template with `renderEmail`: attribute values HTML-escaped, subject single-line/capped, plain-text derived from the HTML with paragraph and list breaks kept, the sending mailbox's signature appended to both parts, tracking pixel appended when `PIXEL_BASE_URL` is set, and — when the sequence has `include_optout` on — an unsubscribe footer linking to `/u/<tracking_token>` in both parts. Immediately before MIME encoding, `formatEmailHtml` (`lib/email/html.ts`) converts the HTML to Gmail web's own markup, a follow-up gets the previous email quoted under a `Re:` subject, and `From` carries the Gmail display name ([`docs/reference/gmail-format.md`](docs/reference/gmail-format.md)). A **follow-up with no subject of its own** (a custom follow-up, or a step on a template with no subject) replies in the enrollment's latest sent thread: `lib/engine/thread.ts` picks the plan, the render reuses that email's subject, and the send passes its `threadId` plus RFC 822 `In-Reply-To`/`References`. A step with its own subject, and every opener, starts a new thread.
6. Fetch an access token (`getMailboxAccess`), build `multipart/alternative` MIME, and send (`sendMessage`, which never retries).
7. Persist `gmail_message_id`, `thread_id`, `sent_at`, and rendered snapshots; then set `current_step`, schedule the next step at that step's `days_after_previous` moved into the window, or mark the enrollment `completed`.
8. Failure policy: 429 retried at +60s and +300s (three attempts total); network/timeout, 408, and 5xx are ambiguous and reconciled by RFC 822 (never resent); sender-side 4xx → `failed`, remaining cancelled, enrollment `stopped`, no suppression (the poll supplies bounce suppression); revoked/undecryptable token → mailbox `paused` and the message requeued without consuming an attempt; ambiguous → one RFC 822 reconciliation, otherwise the row stays `sending`.

### 3. Reply and bounce poll (`/api/cron/poll`, every 5 minutes)

**M4 status:** steps 1–4 are implemented for every active mailbox. The poll writes `events`, updates enrollments, adds suppression, cancels remaining steps, and still records the M0 `spike_sends` evidence until the day-8 sign-off. Step 5's full-sync fallback for active enrollments remains M6 work.

1. For each active mailbox, call `history.list` from the stored `history_id`.
2. Match new messages to sent messages from the last 60 days and of every active enrollment (thread id → threading headers → sender email; bounces also by failed recipient, snippet, and subject; a reply falls back to subject only when the sender's company domain has exactly one such lead), ignoring our own mail, auto-replies, and delay notices.
3. Classify: reply, bounce (mailer-daemon), or unsubscribe/stop by keyword.
4. Write `events` (deduped by `source_message_id`), update enrollments (`replied`/`bounced`/`stopped`), add suppression where required, cancel remaining `scheduled` messages, advance `history_id`.
5. On an expired history ID (404), fall back to a full recent-thread sync for active enrollments.

### 4. Inbox and Engagement (M6)

**M6 status:** implemented. Detail: [`docs/reference/inbox-engagement.md`](docs/reference/inbox-engagement.md).

- **Inbox list:** `GET /api/inbox[?sequence_id=]` reads `events(type='reply')` — the rows the poll already wrote — joined through `messages` (thread id, mailbox, `to_email`) and `enrollments → sequences + leads`. Newest first, collapsed to one row per `thread_id` (its latest reply), so replies from a CC'd third party stay in the same conversation; rows that cannot open a conversation or name a sender are skipped.
- **Thread view:** `GET /api/inbox/threads/:threadId` resolves the stored `messages` row for that thread (mailbox, enrollment, subject/recipient fallbacks), fetches `threads.get?format=full`, and extracts bodies with the pure `lib/gmail/body.ts` (first `text/html`, else `text/plain`). Each message is marked `isOwn` from the `SENT` label or the mailbox address set.
- **Reply:** `POST .../reply` anchors on the last human inbound message (`lib/inbox/reply.ts`, skipping mailer-daemon/postmaster and auto-submitted messages and preferring `Reply-To`), resolves the chosen Reply / Reply all / one-participant option against the live thread (`lib/inbox/recipients.ts`; the browser never supplies an address to send to), builds a multipart/alternative MIME message (authored HTML + a structured plain-text alternative) with `threadId`, `In-Reply-To`, `References` and one `Re: `, sends from the mailbox that sent the original, and records `manual_replies` with the browser's `client_token` (a repeated POST returns the recorded result and never resends; a definite failure can retry with the same token, and an unconfirmed send returns `reply_unknown` after thread/search reconciliation). No pixel, no opt-out footer, no daily-cap contribution, and no `messages`/`enrollments` write. An ambiguous Gmail failure is reconciled from the thread first, then the RFC 822 search; if it cannot be confirmed it is recorded `unknown` and returns `reply_unknown`, never `failed`; a post-send bookkeeping failure is swallowed so the composer cannot invite a duplicate reply.
- **Sequence detail tabs:** `app/(app)/sequences/[id]/(detail)/` is a route group whose `layout.tsx` renders the shared header and tab bar, with Overview (`page.tsx`, including the step timeline) and Engagement as real routes; the draft editor stays outside the group.
- **Engagement:** the tab loads every `enrollment` of the sequence (name from `leads`, email falling back to `messages.to_email`) plus that sequence's `open` and `reply` events, and reduces them with the pure `lib/engagement/aggregate.ts` into one row per contact (replied, only opened, or not engaged; opens, proxy opens, last activity). `GET /api/engagement?sequence_id=` exposes the engaged-only aggregation (one row per enrollment with at least one open or reply) over JSON; the tab's every-contact view is server-rendered.
- **Rendering:** email HTML goes into a sandboxed `<iframe srcdoc>` with `allow-same-origin allow-popups` (never `allow-scripts`) and a `default-src 'none'` CSP; remote images and scripts never load.

### 5. Open pixel

- `GET /api/t/o/[token]` (public, `.png` suffix stripped) always returns a 1×1 GIF, records an `open` event for a matching `tracking_token`, flags `probable_proxy` (prefetch/preview purpose, known proxy user agent, or a fetch within 15 seconds of send), skips requests carrying an owner session cookie, and never writes on `HEAD`.

### 6. Lead enrichment (Add lead)

1. **Add lead** takes a full name plus one identifier: a company domain or a LinkedIn profile URL (a LinkedIn host must be a profile URL; a company page is rejected). The list is the one open on the People page. No manual field form is shown.
2. **Company domain:** the domain's own site supplies the company name; one Tavily search feeds a grounded DeepSeek extraction of company, job title, location, and the person's LinkedIn profile URL. When no profile surfaced, one name-plus-company "linkedin profile" search selects a `/in/` result only when it names the person and a known employer. The exact profile page then refines the fields (falling back to one general search for the exact URL when LinkedIn does not index the slug). A location-focused search is the last resort for a missing city. won.dev (`lib/finder/wondev.ts`, `POST /enrich/people/find`) is asked by name and domain, or by the LinkedIn profile link; one answer carries the verified work email, title, employer, location and LinkedIn page, and what it states wins over the web read. An answer still `processing` is asked for again within the request's time.
3. **LinkedIn profile URL:** one exact-page search, a grounded extraction with the snippet as its floor, then the finder by profile URL, falling back to name and domain. When LinkedIn does not index the page by slug, one general search for the exact URL recovers the public snippet; a 422 is returned only when neither the page nor a verified email can be found.
4. **Cache:** `found_emails` is checked for name+domain lookups and every result is stored regardless of status; a lookup by LinkedIn handle never uses the name+domain cache (a namesake can share both). Only `valid` / `accept_all` addresses are used.
5. **Grounding and timing:** every AI value must appear in the results that produced it; an unsupported value is null. All enrichment calls finish before the single `createLead` write, and the explicit Add click is the only path into `leads`.


### 7. Health, invariants, and recovery (M17, built, not deployed)

Operations and thresholds are in [`docs/reference/reliability.md`](docs/reference/reliability.md).

1. The tick and the poll write a `cron_runs` row at start and finish (`lib/health/heartbeat.ts`), best effort and time-boxed so it never blocks a send.
2. Each then runs the health checks (`lib/health/checks.ts`): the other job's staleness, paused mailboxes, repeated send failures, and on the tick the invariants. Findings are upserted into `app_errors` and never repaired.
3. Unacknowledged problems are emailed to `OWNER_EMAIL` through an active mailbox, at most once per 6 hours. With no working mailbox, or both jobs stopped, only the in-app banner shows them.
4. Settings → Health reads `GET /api/health`; recovery actions (`lib/recovery`) check Gmail first, refuse when in doubt, send nothing themselves, and write `recovery_actions`.

### 8. MCP connection and agentic task (V1.1, M18, built, not deployed)

1. Ben opens Settings > Profile, copies the MCP address, and adds it once as a custom connector in Claude and in ChatGPT.
2. The client discovers the OAuth metadata (`/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`), registers itself (`/api/oauth/register`), and sends Ben to `/api/oauth/authorize`. That step requires his owner session and shows what the client may do. A grant is stored in `mcp_grants` with hashed tokens.
3. The client calls `POST /api/mcp` with the bearer token. The handler checks the token, scope, audience and rate limit, then runs one tool from the chatbox set. Tools call the same owner-gated repository functions as the chatbox, so suppression, double-send protection and the reply guard are unchanged. A request that has read a reply can change nothing.
4. Each call writes `agent_activity` (client, tool, outcome, a short safe summary) and `api_usage` (counts only). The Dashboard shows Agent activity; Settings > Profile shows last use.
5. **Disconnect** sets `revoked_at` on every grant for that client; the next call is refused. A connection that reads a reply can change nothing for 15 minutes.
6. From the Dashboard, the model picker opens the chosen client with the request pre-filled. Levyr cannot start the model itself, because the model runs in the client on Ben's plan.

### 9. Two-day health checks (V1.1, M21, built, not deployed or verified)

1. `pg_cron` fires `POST /api/cron/healthcheck` once a day. The endpoint authenticates with the cron secret and returns at once unless 47 hours have passed since the last completed run, so a missed day never stretches the gap.
2. It runs the app checks (heartbeats, invariants, queue state, mailbox token and Gmail profile call, cursor lag, errors, migration version, RLS and grants, buckets, unauthenticated-access refusals, pixel, MCP metadata, environment names, month-to-date spend, public pages and favicon) and the demo probes (reachable, `noindex`, fixtures and chat route, no production secret or database reachable, sending/cron/pixel disabled, spend store and cap). The demo is probed from outside; if it is down only its checks fail.
3. Nothing sends email, makes a paid lookup, or writes leads, messages or enrollments. Credentials are tested with free or auth-only calls, or by presence. Every check has a timeout.
4. Results go to `health_check_results` and a `cron_runs` heartbeat. A warn or fail is upserted into `app_errors` and alerted once through the M17 channel; a run missing for more than 50 hours alerts as a stale heartbeat. The Health page's Two-day checks section shows the latest run, the next due time and each check, with **Run now**.

## Version 1 design (planned, not built)

Requirements: spec §1.5 (features) and §1.8 (scope). Rows marked built exist locally; move each part into the sections above as it ships.

| Component | Planned design |
|---|---|
| Dashboard `/dashboard` (built, M12) | Owner-gated server page and new post-login home. Stats are read from `leads`, `messages`, `events`, `enrollments`, `sequences`, using the metric rules in `lib/sequences/metrics.ts`. |
| Chatbox (built, M12; changed by M18) | No in-app model since 2026-12-30: `POST /api/chat` is removed and requests are handed to Claude or ChatGPT, which use the chat tools through MCP. The Dashboard sidebar always shows, with New chat and any saved chats (Ben, 2026-12-30); hand-offs to Claude or ChatGPT are not saved. The demo still answers in the chat (`/api/demo/chat`, DeepSeek) as **DeepSeek V4.1 Flash** and saves nothing. |
| Queue | Read-only view of `messages` not yet sent: recipient, sequence, mailbox, due time, hold reason. No scheduling change. |
| Sign-in every 12 hours | Enforced by the app: a signed login-time value checked by `requireOwner()`/`apiOwnerGate()`; older than 12 hours requires a new sign-in. |
| Web search | **Superseded 2026-12-30:** the built-in web-search test is dropped and Tavily stays. |

### Demo deployment

```
Visitor ──invite link──► Demo Vercel project (DEMO_MODE)
                           ├─ fictional fixtures; edits stay in the browser
                           ├─ simulated send, sample email-finder results
                           ├─ DeepSeek (demo-only key): chatbox
                           └─ small demo-only store: invite codes and spend ledger
```

Built (M13), not deployed. Details: [`docs/reference/demo-site.md`](docs/reference/demo-site.md).

- No production database, secrets, mailboxes, cron, or pixel. No Gmail key; the finder key is the demo's own limited use.
- $1 of credit per invite code, a global spend cap across all codes, and a hard limit on the provider account where offered. The server checks the budget before each AI call.
- Visitor text is sent to DeepSeek to answer a request but is not stored by the demo; the only server-side records are codes and usage counters.
- The chat route answers from the fixtures plus the visitor's session changes sent with the request.
- Because visitors never connect Gmail, the demo needs no Google OAuth verification.

## Version 1.1 design (planned, not built)

Requirements: spec §1.5 and §1.9 (M18–M25). Move each part into the sections above as it ships.

| Area | Design |
|---|---|
| AI providers (M18) | Claude Sonnet 5.5 and ChatGPT 6.2 Sol (medium) answer the chat through Levyr's MCP server, on Ben's own plans with no key. DeepSeek does background work only (bios, extraction, Autofill, summaries) behind one engine interface. Anthropic does not allow subscription login in third-party apps, so Claude cannot be called from inside Levyr without an API key. |
| Usage bar (M19) | Calendar month in `settings.timezone`. Won.dev usage only. Fills against won.dev's remaining credit when readable, otherwise against `settings.wondev_monthly_budget_usd`. Billed lookups only: not-found company records and `found_emails` cache hits are free and not counted. AI usage (MCP) is not part of the bar. |
| Loading screen (M20, built, not deployed or verified) | A server-rendered overlay in the `(app)` route group layout (not the root layout), visible in the first HTML, so no app content flashes. A client timer keeps it up for at least 4 s and it is gone by 10 s, including a 400 ms fade; a CSS backstop also ends it at 10 s. Client navigation never remounts the layout, while every document load does, and the landing page and `/login` sit outside it, so no pathname check is needed. The cookies `levyr_splash` and `levyr_opened`, the demo's proxy cookie and `lib/auth/splash.ts` are removed. |
| Health checks (M21) | See flow 9. |
| Icon (M22) | `app/icon.png` and `favicon.ico` carry the rounded-corner icon (source `Levyr Icon 1024x1024.png`); `public/levyr-app-icon.png` is the square source; `app/apple-icon.png` is a full-bleed black square. The `Logo` component's icon-only form is the transparent mark (`public/levyr-mark.png`, 20px); the lockup is unchanged. `app/manifest.ts` lists the 192 and 512px copies; `proxy.ts` leaves `/manifest.webmanifest` public. |
| Location (M23) | One pure formatter after the AI step: US `City, ST` or full state name; elsewhere `City, Country` or country, spelled out. Ambiguous or unparseable input stays as written. Typed and CSV values are untouched. A dry-run backfill script normalizes existing rows with approval. |
| Search (M24) | The input keeps its own state and never reads the address bar while focused. The URL is updated inside a transition after a pause of about 400 ms, so the previous page stays on screen instead of a `loading.tsx` skeleton replacing the header and the box. Stale responses are ignored. |
| Photo (M25, built) | Client-side canvas crop to 512 px, kept as a data URL in `profile.photo`. The original goes straight to the private `profile-photos` bucket on a signed URL; its path and `{x, y, scale}` are stored so **Adjust** reopens without a new upload. |

## Persistence overview

| Group | Tables |
|---|---|
| Sending | `mailboxes`, `templates`, `sequences`, `sequence_steps` |
| Audience | `folders`, `lists`, `leads`, `lead_list_members`, `lead_tags`, `companies`, `tags`, `company_tags`, `company_list_members` |
| Engine | `enrollments`, `messages`, `events`, `manual_replies`, `suppression` |
| Email lookup | `found_emails` |
| Config / identity | `settings` (single row, `id = 1`), `app_owner` |
| Reliability (M17) | `cron_runs`, `app_errors`, `recovery_actions` (`20261226160000_reliability.sql`) |
| V1.1 (planned) | `mcp_clients`, `mcp_grants`, `agent_activity` (M18); `settings.wondev_monthly_budget_usd` (M19); `health_check_results` (M21); `profile.photo_original_path`, `profile.photo_crop` (M25). All additive; names proposed. |
| Temporary (M0) | `spike_sends`; `mailboxes.token_issued_at` is an additive column |

`spike_sends` exists only so the M0 console can match replies and bounces to the email that produced them across serverless restarts. It is owner-only under RLS with a SELECT grant to `authenticated`, and is folded into `messages` or dropped when M4 lands. `mailboxes.token_issued_at` is not in spec §2.3; it records when the current refresh token was stored so the day-8 check can report its age. Reconnecting a mailbox refreshes it.

Key relationships: `sequences.mailbox_id → mailboxes`; `sequence_steps.sequence_id → sequences`; `enrollments(sequence_id, lead_id)`; `messages.enrollment_id → enrollments`, `messages.step_id → sequence_steps`; `events.message_id/enrollment_id`; `manual_replies.enrollment_id` nullable.

Profile (Settings > Profile): one `profile` row and `profile_documents` rows (`20261228130000_profile.sql`). Document bytes go from the browser to the private `profile-documents` bucket on a signed upload URL; they are read only through one-minute signed URLs from the owner-gated `GET /api/profile/documents/:id`.

Composer attachments are objects, not rows: `20261118150000_email_attachments_bucket.sql` (applied to the linked project on 2026-11-18) creates the public `email-attachments` Storage bucket (10 MB, PNG/JPEG/GIF/WebP/PDF). `POST /api/uploads` is owner-gated and issues one signed upload URL for a random path; the browser uploads with the public anon key, and the resulting public URL is inserted into the email body. No service-role key reaches the browser.

Audience membership is `lead_list_members` and `company_list_members`. Deleting a list cascades only its membership rows; a lead or company that belonged only to that list remains in its table but is unreachable from the list-scoped UI until it is added to another list. `lists.type` keeps the two audiences separate, and `folders.type` keeps folders from crossing them. Templates join to sends only through `sequence_steps.template_id` (there is no `template_id` on `messages`), and `sequence_steps.template_id` has no `on delete` action, so a referenced template cannot be deleted. `leads` has no website column and no company link.

Notable constraints:

- `one_active_enrollment_per_lead` is a partial unique index (`enrollments (lead_id) where status = 'active'`), so a contact can be in only one active sequence. `20261118200000_parallel_active_enrollments.sql` dropped it for a day; `20261118230000_restore_single_active_enrollment.sql` recreates it and restores the skip-already-active `launch_sequence()`.
- `guard_lead_delete` (replaced by `20261201130000_lead_delete_contact_only.sql`) is a BEFORE DELETE trigger on `leads`: it locks the lead's messages in non-completed sequences, raises `lead_in_enrollments` only when one of them is `sending` or `sent`, and otherwise deletes the lead's uncontacted enrollments in those sequences, removes its id from their `audience_lead_ids`, and completes any sequence left with no active enrollment. Uncontacted draft/active audiences therefore never block a delete. `enrollments.lead_id` is nullable with `on delete set null`, so deleting a contact from a completed sequence keeps that sequence's enrollments, messages, events, and metrics.
- `messages_due` — partial index on `scheduled_at where status='scheduled'`.
- `found_emails_lookup` — unique on `(lower(full_name), lower(domain), provider)`.
- `leads.email` is `citext` and unique when present; it is optional (`20261123120000_leads_email_optional.sql` drops the NOT NULL and rejects blank strings), so a LinkedIn-only contact can be recorded. NULLs are distinct under the unique constraint. A lead without an email is classified as blocked in the sequence audience and is never enrolled.
- `leads.goal` is unused: the goal feature was removed on 2026-12-26 and the column keeps its old values.
- M2 support indexes — `lead_list_members(list_id, lead_id)`, `company_list_members(list_id, company_id)`, `lists(folder_id)`, `company_tags(tag_id)`, unique `tags(lower(name))`, and `leads`/`companies` `(created_at desc, id desc)` — in migration `20261115140000_m2_indexes.sql` (additive; no table, RLS, or grant changes).
- M3 adds no migration. Open-rate indexes were deferred until M4.
- M4's additive migration (`20261115190000_m4_sending_engine.sql`) adds `messages.mailbox_id/to_email/rendered_body/rendered_body_text/claimed_at/reconcile_attempts`, `events.source_message_id`, a tracking-token default, the claim/cap/open indexes, unique `events(source_message_id)` and suppression keys, and `claim_due_message()` (service-role only). It also opens the open-rate indexes deferred from M3. A follow-up migration (`20261115200000_m4_engine_hardening.sql`) adds `messages.after_send_pending` + its index and a unique `(enrollment_id, step_id)` index for idempotent next-step creation; **applied to the linked project on 2026-11-15** with Ben's approval.
- M5's additive migration (`20261116090000_m5_sequences.sql`) adds `sequences.paused_at`, `audience_list_ids`, and `audience_lead_ids`; metrics/audience indexes on `enrollments`, `messages`, and reply `events`; a replaced `claim_due_message()` with the `s.paused_at is null` predicate; and service-role-only `replace_sequence_steps(uuid, jsonb)` and `launch_sequence(uuid, uuid[], timestamptz)`. **Applied to the linked project on 2026-11-15.**
- M5's per-recipient override migrations (`20261116120000_m5_recipient_overrides.sql` and `20261116140000_m5_recipient_override_claim.sql`) add `sequence_step_overrides` (owner-selectable, SELECT-only grant) and replace `claim_due_message()` so `coalesce(override, step override)` drives the send. **Applied to the linked project on 2026-11-16.**
- `20261118210000_tag_colors_and_lead_tags.sql` adds nullable `tags.color` with a palette check and the `lead_tags` join table (owner-selectable, SELECT-only grant) plus a `lead_tags(tag_id)` index. **Applied to the linked project on 2026-11-18.** The People tags column and lead-tag API were removed the same day; `lead_tags` remains in place but no code reads or writes it.
- The other 2026-11-18 migrations: `20261118120000`/`20261118130000` (nullable folder/list/member positions and the reorder RPCs), `20261118140000_m5_thread_followups.sql` (blank custom follow-up subject in `replace_sequence_steps()`), `20261118150000_email_attachments_bucket.sql` (public `email-attachments` bucket), `20261118200000_parallel_active_enrollments.sql` (drops the unique index and replaces `launch_sequence()`; reverted by `20261118230000_restore_single_active_enrollment.sql`), and `20261118220000_templates_optional_subject.sql` (drops the subject NOT NULL and rejects blank strings; follow-up templates may omit the subject). **All applied to the linked project on 2026-11-18, including the restore migration.** `20261118240000_settings_send_window.sql` adds `settings.default_window_days`/`default_window_start`/`default_window_end` for the Settings > Defaults send window, `20261118250000_remap_step_overrides.sql` adds the service-role `remap_sequence_step_overrides()` used when wizard steps are removed, and `20261118260000_launch_requires_enrollments.sql` makes `launch_sequence()` raise `no_eligible_leads` (rolling back) when a race leaves it with no enrollments. **All applied to the linked project on 2026-11-18.** `20261119000000_atomic_step_replace.sql` replaces `replace_sequence_steps(uuid, jsonb)` with `(uuid, jsonb, int[], int)` so the step swap, override remap, and trailing cleanup run in one transaction; **applied 2026-11-19.** `20261119010000_step_save_idempotency.sql` adds `sequences.last_step_save_id` and a `p_step_save_id` parameter so the remap runs once per batch of unsaved edits even when the step count is unchanged; **applied 2026-11-19.** `20261123120000_leads_email_optional.sql` drops `leads.email` NOT NULL and adds `leads_email_not_blank`; **applied 2026-11-23.** `20261123130000_move_list_between_folders.sql` adds the service-role `move_list()` that refiles a list across folders and renumbers both containers in one transaction; **applied 2026-11-23.** Cross-folder sidebar drag-and-drop still needs a browser test.

## Security boundaries

| Boundary | Control |
|---|---|
| Browser → app (M1) | Supabase session; `proxy.ts` performs an optimistic redirect/401 and `app/(app)/layout.tsx` performs the authoritative `getUser()` + `OWNER_EMAIL` check. No signup route; the email allowlist is a second gate. |
| Browser → M2 audience APIs | Every method calls `apiOwnerGate()` (owner session) before any read or write; the handler uses the service-role client; `authenticated` remains SELECT-only under RLS. |
| Browser → M3 template APIs | The same `apiOwnerGate()` gate on every template method; the preview endpoint is stateless, performs no DB access, and escapes rendered output as React text (never `dangerouslySetInnerHTML`). |
| Browser → M5 sequence APIs | `apiOwnerGate()` on every sequence method; launch and step replacement go through service-role-only RPCs that lock the row and require `draft`; draft-only PATCH/DELETE repeat the status check. |
| Browser → M0 spike routes (temporary) | M1 adds the owner session. The HMAC-signed `gatherer_spike` cookie derived from `CRON_SECRET` remains the second layer: 12-hour expiry, constant-time key comparison at unlock, in-process 5/minute rate limit. |
| Google OAuth callback | State nonce in the `gatherer_oauth_state` cookie, httpOnly, `SameSite=Lax`, path `/api/mailboxes`, 10-minute expiry; every callback response clears it |
| Browser → database | `authenticated` role has **SELECT only**; RLS policies call `is_owner()`. The M1 hardening migration revokes write privileges that Supabase default privileges may have granted. |
| Server → database | Service-role key, server-only; every mutation re-checks the owner because RLS does not apply |
| Supabase scheduler → Vercel | `/api/cron/poll` and `/api/cron/tick` require `Authorization: Bearer $CRON_SECRET` with a constant-time compare |
| Recipient → app (pixel) | Token-keyed public pixel; no data leakage beyond the 1×1 GIF |
| Secrets at rest | Gmail refresh tokens AES-256-GCM with AAD `gatherer:refresh-token:v1`; key in env and never rotated after first connect |
| Secrets in transit to the browser | `GET /api/mailboxes` serializes an explicit public shape; `refresh_token_enc` never leaves the server |
| Third-party | won.dev, DeepSeek (until M18), Tavily keys server-only |
| MCP client → app (V1.1) | OAuth bearer token on `/api/mcp` only; consent needs the owner session; tokens hashed, scoped, audience-bound, rate-limited and revocable; the tool set has no send, launch or delete; stored text is data |
| Health probe → demo (V1.1) | Public, read-only demo health response with safe fields only; the demo holds no production secret, so a probe can reveal none |

## Deployment topology

- **Vercel:** one Next.js deployment, production branch `main`; app routes, cron endpoints, and pixel all served from the same origin. M1, M2, and M3 are merged and verified on the deployed app (2026-11-15); M4 is merged and verified on production for the non-send criteria (2026-11-15); M0 remains merged but in progress pending its production mailbox round trip and day-8 token check.
- **Supabase:** hosted Postgres + Auth + scheduler; migrations applied only via `supabase/migrations/`. Local development and the deployed app share the same linked project, so they read and write the same `mailboxes` rows.
- **Google Cloud:** OAuth client with exact redirect URIs for both environments: `http://localhost:3000/api/mailboxes/callback` and the production callback. Each environment sets `GOOGLE_REDIRECT_URI` to its own value.
- **Env:** every variable from `.env.example` must exist in Vercel production.
- **Reliability (M17):** heartbeats, the Health page, and checks ride the existing deployment and database. Alerts are Gmail email, so a total Gmail failure reaches only the in-app banner.
- **V1.1 (planned):** the MCP endpoint, the usage bar, the loading screen, the two-day checks and the photo editor ride the existing Vercel deployment and Supabase project (only the loading screen is built, not deployed). The demo gets the loading screen, the icon, the location format, the stable search and the usage bar; it has no connectors or photo editor and is probed by production.
- **Demo (built, not deployed):** a separate Vercel project with `DEMO_MODE`, fictional fixtures, and no production database or secrets. Sending, mailboxes, cron, and pixel are disabled. Visitor records stay per-browser; AI features use a demo-only key with capped credit (see Version 1 design). See [`docs/reference/demo-site.md`](docs/reference/demo-site.md).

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
| Expired Gmail history ID (404 or `invalidArgument` naming `startHistoryId`) | Sweep the 60-day match window (our threads, delivery agents, contacted domains), and reset the cursor only when the whole sweep completed |
| Tavily/DeepSeek unavailable (M7 enrichment/import) | The add fills what it can and leaves the rest blank; a LinkedIn URL with no page and no verified email returns 422 (only Tavily failing blocks that path) |
| Tick stops firing (job disabled, URL or secret changed) | The poll's checks raise a stale-tick banner and email |
| Poll stops or lags, so replies go unrecorded | The tick's checks raise a stale-poll banner and email |
| Sequence stalls (no next message, stuck `sending`, stuck `after_send_pending`) | Invariant findings on the Health page |
| Duplicate send slips past the unique index | An invariant reports it; reconciliation still prevents the resend |
| Database lost or corrupted | Restore steps in the runbook; retention not yet confirmed and no restore rehearsed |
| MCP token leaked or client misbehaves (V1.1) | **Disconnect** revokes every grant; the next call is refused; `agent_activity` shows what was called |
| Claude or ChatGPT connector stops working (V1.1) | Connections shows the last successful use; the two-day check flags an unreachable endpoint or expired grants; re-add the connector |
| Two-day check run missed (V1.1) | Alert after 50 hours; **Run now** on the Health page |
| Replacement AI engine unavailable (V1.1) | One-shots fall back to their deterministic floors and the add still saves what it can, as today |

## Remaining gaps

As of 2026-12-19 (`project_status.md`): M1, M2, M3 and M5 are complete. M0 (production mailbox round trip, day-8 token check), M4 (bare-“stop” re-test), M6 (inbound timing, failed-send path) and M7 (remaining criteria) have open checks. The post-M7 features are merged at `3bf830f` but not production-verified. M17 (reliability) is built locally and not deployed; `project_status.md` has the current state of M8–M17. M18–M25 (Version 1.1, decided 2026-12-30) are planned and not started; open design questions are in spec §1.7 items 5–9.
