# Project Status

> **Purpose:** Track milestones achieved, current progress, and the last stopping point so any session can resume without re-deriving state.
>
> **Scope:** Milestone status, what exists versus what is only specified, blockers, and the concrete next actions. Design detail lives in `architecture.md`; change history lives in `changelog.md`.
>
> **Maintenance:** Update the snapshot date and the affected sections at the end of any work session, and whenever a milestone or checklist item changes. "Done" means verified on the deployed Vercel app (spec §1.6), not locally.

**Snapshot:** 2026-11-15
**Phase:** M4 implemented and locally verified (live Gmail send/reply/bounce verification deferred to M5); M1–M3 production-verified; M0 production round trip and day-8 token check pending
**Branch:** `main` at `a5dcef0` with the M4 work uncommitted (M3 review-fixes merge `756c2e7`; M3/Leads merge `c24f819`; M1 merge `59f7e88`; nav refinements `e589349`; mandatory-reviewer workflow `a2b6393`; M2 merge `8366177`; M2 field/column fixes `c5447e4`). The M0/M1/M2/M3 work branches are kept.

## Milestones

| Milestone | Scope | Status |
|---|---|---|
| Setup | Accounts, secrets, Supabase, Google Cloud, Vercel, scheduler | **Complete** for infrastructure (checklist A–G, with D.6 and the shadcn/ui part of G corrected; section I exit criteria still unticked) |
| M0 | Gmail connection spike — OAuth both mailboxes, send, reply detection, bounce, token survival | **In progress** (criteria 1–4 verified locally on 2026-11-15; production repeat and day-8 check pending) |
| M1 | Auth, layout, nav, Inter theme | **Complete** (verified on production 2026-11-15) |
| M2 | Leads and Companies | **Complete** (verified on production 2026-11-15) |
| M3 | Templates | **Complete** (verified on production 2026-11-15) |
| M4 | Scheduler and sending engine + Settings | **In progress** (implemented and locally verified 2026-11-15; live Gmail send/reply/bounce verification deferred to M5; uncommitted) |
| M5 | Sequences UI | **Not started** |
| M6 | Inbox and Engagement | **Not started** |
| M7 | Finder | **Not started** |
| M8 | DeepSeek personalization | **Not started** |
| MVP complete | M0–M8 + one real sequence + a week of clean runtime + spend < $49/mo | **Not started** |
| Demo site | Public shareable demo: separate deployment, fictional fixtures, no production DB/secrets, no sending, no visitor storage (final step after MVP) | **Not started** |

### M0 criteria (spec §1.6)

| # | Criterion | Evidence state |
|---|---|---|
| 1 | Both mailboxes (personal Gmail, Lehigh Workspace) complete OAuth | **Verified locally (2026-11-15)** after registering the localhost redirect URI. Confirm both addresses are `active` in the panel; production connection still pending. |
| 2 | A test email through the Gmail API arrives in a real inbox (not spam) | **Verified locally (2026-11-15).** |
| 3 | A reply appears via `history.list` with the correct thread ID | **Verified locally (2026-11-15).** Reply/bounce collection now also runs automatically from `/api/cron/poll`. |
| 4 | A deliberately bad address produces a detectable mailer-daemon | **Verified locally (2026-11-15).** The DSN may arrive in a separate thread; matching handles that. |
| 5 | OAuth consent is “In production” and a refresh token survives more than 7 days (check on day 8) | **Pending.** The production connect is the authoritative one and restarts `token_issued_at`; do not reconnect after it, then run Test refresh token on day 8. |

"Done" for M0 also requires all five on the deployed Vercel app, not only locally.

### M1 criteria (spec §1.6)

| # | Criterion | Evidence state |
|---|---|---|
| 1 | Only Ben's account can log in with email and password; signups are disabled; unauthenticated page and API requests are rejected | **Verified on production (2026-11-15).** Owner email/password login succeeded; a temporary non-owner account was rejected with the generic error; Supabase `disable_signup` is true and a public signup attempt returned 422; unauthenticated pages redirect and APIs return 401. The temporary account was deleted. |
| 2 | Left nav collapses to icons, expands on hover/focus, Settings gear at the bottom, sub-page column renders | **Verified on production (2026-11-15).** Nav expanded 64px → 176px on hover; Settings pinned at the bottom; People/Companies sub-page links render; mobile drawer opens. |
| 3 | Inter (300/400/500/600/700) loads via `next/font/google`; `#229DC8` accent; logo in place | **Verified on production (2026-11-15).** Body computed font includes Inter; `--brand` is `#229DC8`; the 32px logo lockup renders. |

M1 is **complete**: all three criteria were verified on the deployed Vercel app on 2026-11-15.

### M2 criteria (spec §1.6)

| # | Criterion | Evidence state |
|---|---|---|
| 1 | Create/rename/delete folders and lists (people and companies, kept separate); unfiled lists display | **Verified on production (2026-11-15).** Created, renamed, and deleted folders/lists for both types; deleting a folder moved its list to Unfiled; People and Companies lists stayed separate. |
| 2 | Add lead and Add company pop-ups validate with Zod and save; duplicate email rejected with a clear message | **Verified on production (2026-11-15).** Added and edited a lead/company with optional fields blank; a case-different duplicate email returned the clear "A lead with this email already exists." message. Blank optional fields were fixed during this check. |
| 3 | A lead can belong to multiple lists; tables show the specified columns; search filters live | **Verified on production (2026-11-15).** The lead appeared in both selected lists; all six People columns and five Companies columns rendered; debounced search and the no-match state worked. |
| 4 | Tags can be created and applied to companies; tag column renders | **Verified on production (2026-11-15).** Created and applied a tag, saw the badge in the Custom tags column, and confirmed case-insensitive reuse. |
| 5 | Tables stay usable with 5,000 leads (pagination or virtualization) | **Verified on production (2026-11-15).** A temporary 5,000-row seed rendered page 1 (50 rows) in 1.28s and page 100 in 1.03s; search returned the matching lead and the no-match state. All seeded rows/list/folder were deleted with zero residue. |

M2 is **complete**: all five criteria were verified on the deployed Vercel app on 2026-11-15.

### M3 criteria (spec §1.6, with Ben's UI revision)

Ben revised the M3 surface on 2026-11-15: the list shows the template name, its subject, and the created date (no body or open rate), the editor is one email composer with no preview, and attribute preview moves to the sequence wizard (M5). Those revisions replace the spec's table/preview wording below.

| # | Criterion | Evidence state |
|---|---|---|
| 1 | Template CRUD with subject and body; “Add template” sits top right and opens the editor | **Verified on production (2026-11-15).** “Add template” sits top right; create, edit (prefilled), and delete (confirm) all worked in an authenticated browser run against the deployed app. |
| 2 | The list shows the template name and when it was created | **Verified on production (2026-11-15).** A row with **Email template** and **Created** titles shows a large name, the subject on one truncated line beneath it, the created date, and a chevron linking the row into editing. There is no 3-dot menu and no open-rate column; Delete lives on the edit page. |
| 3 | The editor is a single email composer: name, subject, rich body, formatting, link/image insert, attribute insert | **Verified on production (2026-11-15).** Name field, subject row, bold/italic/underline/lists/link/image toolbar, and an **Insert attribute** popover with optional fallbacks; a saved body kept `{{first_name}}`, `<strong>`, and `<img>` HTML. The editor has no preview and stacks cleanly at 375px. |
| 4 | All six attributes resolve and `{{attr|fallback}}` works | **Verified on production (2026-11-15).** The renderer resolves all six, derives name parts, and applies fallbacks; `/api/templates/preview` returns the rendered subject/body plus `unresolved` flags. |
| 5 | Unit tests cover the renderer (empty values, nested pipes, unknown attributes) | **Verified locally (2026-11-15).** `lib/templates/render.test.ts` covers empty and whitespace-only values, fallbacks, empty and brace-containing fallbacks, nested pipes (`{{a|b|c}}` → `b|c`), unknown attributes with and without a fallback, case/whitespace, unclosed braces, and aggregation; schema, body, format, and open-rate tests accompany it. |

M3 is **complete**: all five criteria passed on the deployed Vercel app on 2026-11-15. The authenticated production run passed 25/25 checks (tab titles on nine routes, the list and row layout, composer formatting/link/image/attribute insert, HTML persistence, edit, delete, 375px) plus the Companies inline-tag check 8/8; unauthenticated `/api/templates` returns 401 and `/sequences/templates` redirects to `/login`. Test data was removed and the temporary session revoked. The template editor deliberately has no preview (the sequence wizard will preview rendered emails and flag unresolved attributes); open rates are computed by the API but not displayed, and stay `0`/`null` until M4 sends email.

### M4 criteria (spec §1.6)

| # | Criterion | Evidence state |
|---|---|---|
| 1 | `pg_cron` fires every minute and the tick rejects calls without the shared secret | **Implemented; verified locally (2026-11-15).** `/api/cron/tick` returns 401 without the cron secret. The Supabase job is scheduled; a production 200 has not been observed yet. |
| 2 | Two simultaneous ticks never send the same message twice | **Verified locally with seeded rows (2026-11-15).** Two concurrent claims returned two different messages, never the same row (`FOR UPDATE OF m, mb SKIP LOCKED`). Live double-send observation is deferred to M5. |
| 3 | Daily limit per mailbox, weekdays, per-sequence window/timezone, randomized gaps | **Verified locally with seeded rows (2026-11-15).** Claims are rejected at the cap and outside the weekday/window; a claim stores the gap and blocks a second claim; settings edits are read live. Live log observation deferred to M5. |
| 4 | Stop-on-reply: a manual Gmail reply cancels the next step and sets `replied` | **Implemented (poll writes `events`, sets `replied`, cancels remaining; preflight re-checks the thread) and unit-tested. Live verification deferred to M5.** |
| 5 | Bounce sets `bounced` and cancels; unsubscribe/“stop” suppresses and stops | **Implemented and unit-tested (match/decide/whole-word “stop”); live DSN/reply verification deferred to M5.** |
| 6 | Retries (429/5xx exponential, max 3), permanent failure, revoked token pauses the mailbox | **Implemented and unit-tested (retry schedule, error classification); live Gmail failure paths deferred to M5.** |
| 7 | Suppression is checked immediately before every send | **Implemented in preflight; verified by review and unit tests. Live send deferred to M5.** |
| 8 | The claiming query skips a mailbox in its gap, over its cap, or outside its window | **Verified locally with seeded rows (2026-11-15).** |
| 9 | Settings page: connect/disconnect, per-mailbox daily limit, suppression add/remove, defaults | **Verified locally with Playwright (2026-11-15).** Cap edit, disconnect, suppression add/remove, defaults save, and the temporary `/spike` console all passed 17/17 runtime checks. OAuth connect remains a manual check. |
| 10 | Open pixel records an event, flags probable proxies, ignores Ben’s own views | **Verified locally (2026-11-15).** Benign fetch → event, proxy UA → `probable_proxy`, owner cookie → no event, unknown token and HEAD → GIF without writes. |
| 11 | A lead cannot be in two active sequences (DB constraint) | **Verified locally (2026-11-15).** A second active enrollment returns 409. |

M4 is **implemented and locally verified for everything that does not send real email**, including the claim RPC, seeded engine checks (12/12), pixel, Settings, and the DB constraint. The spec's live-send criteria (stop-on-reply, DSN bounce, retry against real Gmail, production cap/gap logs) are **deferred to M5 by Ben's decision** and must be signed off there; M4 is not complete yet. The opt-out link/page and `include_optout` line are also deferred to M5.

## What exists

- `gatherer-project-spec.md` — complete product and engineering design.
- `gatherer-setup-checklist.md` — infrastructure steps, now with the false D.6/G claims corrected.
- `README.md` at the repository root; the living docs live in `Core Documentation/`.
- Supabase project linked; `supabase/config.toml` committed.
- Initial schema migration `20261114052317_initial_schema.sql` applied to the linked project.
- M0 migration `20261115054837_m0_spike.sql` applied: `mailboxes.token_issued_at` and the temporary `spike_sends` table.
- `.env` populated locally; `.env.example` committed; Vercel and Supabase Vault configured per checklist.
- Google OAuth client, Hunter, DeepSeek, and Tavily accounts/keys provisioned (checklist).
- Scheduler jobs created in Supabase (checklist F). `POST /api/cron/poll` runs every five minutes and now writes events/enrollment/suppression; `POST /api/cron/tick` exists (M4) and is called every minute once deployed.
- Caveman logo in `public/`.
- Local Claude Code tooling in `.claude/`: the `/change-docs`, `/git-branch`, and `/git-main` commands, plus the user-only git guard (`.claude/hooks/git-guard.mjs`, registered in the git-ignored `.claude/settings.local.json`). `.claude/settings.json` is empty.
- Next.js 16.4.6 App Router scaffold and M0/M1/M2 code merged to `main` (M0 `4dba866`, M1 `59f7e88`, M2 `c5447e4`); M1 and M2 are production-verified, M0 is not:
  - `app/` — root layout, a root page that redirects to `/leads` (M1), the `/spike` console page, and the M0 route handlers.
  - `lib/` — `env.ts`; `crypto/` (token cipher, server key, spike gate); `cron/` (constant-time bearer auth); `gmail/` (OAuth, REST client, MIME, history, classifier, matcher, errors, types); `spike/` (gate, access-token cache, shared mailbox check, schemas); `supabase/` (service-role client, mailbox and spike-send data access).
  - Automatic reply/bounce polling at `/api/cron/poll` for every active mailbox; the `/spike` page also refreshes itself every minute.
  - Config: `next.config.ts` (Tailwind v4 through Turbopack), `eslint.config.mjs`, `tsconfig.json`, `vitest.config.mts`.
  - Scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `test:watch`.
- **M1 merged to `main` (merge `59f7e88`):**
  - Single-owner Supabase Auth: `lib/supabase/server.ts` (per-request client), `lib/supabase/cookie-options.ts` (httpOnly cookie settings), `lib/auth/` (owner allowlist, safe `next` redirect, login schema, `signIn`/`signOut` actions, `getOwner`/`requireOwner`), and root `proxy.ts` (Next 16 Proxy) protecting pages and APIs.
  - M1 hardening migration `20261115120000_m1_auth_hardening.sql`: revokes writes from `anon`/`authenticated` and keeps `SELECT` for `authenticated`. Applied to the linked project on 2026-11-15; verified with `has_table_privilege`.
  - `/login` under `app/(auth)/`, the authenticated `app/(app)/` route group, and the app shell/nav/sub-nav under `components/app-shell/`. M2 fills the Leads route group; Sequences, Finder, and Settings remain placeholders except for the Settings sign-out card.
  - Inter via `next/font/google` and the `#229DC8` theme tokens in `app/layout.tsx` and `app/globals.css`.
  - The temporary `/spike` console remains, now behind both the owner session and its existing `CRON_SECRET` gate, until the day-8 sign-off.
  - Local M1 checks pass: lint, typecheck, and build; the unauthenticated boundary redirects pages, returns 401 for protected APIs, and leaves `/login`, the OAuth callback, cron, and static assets reachable.
- **M2 merged to `main` (merge `c5447e4`) and verified on production (2026-11-15):**
  - List-scoped People (`/leads`) and Companies (`/leads/companies`) pages behind `requireOwner()`, each a server page that resolves the list tree and one page of rows, plus a client workspace.
  - Audience repositories `lib/supabase/{folders,lists,leads,companies,tags}.ts` and `lib/supabase/pg-errors.ts`; pure modules `lib/{lists,leads,companies}/**`, `lib/api/{owner,responses}.ts`, `lib/pagination.ts`, `lib/validation/url.ts`, and `lib/utils.ts`.
  - Owner-gated route handlers: `/api/folders`, `/api/lists`, `/api/lists/:id/members`, `/api/leads`, `/api/companies`, `/api/companies/:id/tags`, and `/api/tags`.
  - shadcn/ui primitives (hand-copied) and TanStack Table v8; `components.json`; `components/common/`, `components/lists/`, `components/leads/`, `components/companies/`, and `components/ui/`.
  - Migration `20261115140000_m2_indexes.sql` — indexes only, no table/RLS/grant changes — applied to the linked project on 2026-11-15.
  - Local checks: lint, typecheck, **285 tests in 24 files**, and build pass. Unauthenticated APIs return 401 and `/leads` redirects to `/login`; a direct PostgREST smoke test of the lead/company joins and comma/`%` search passed; a 5,000-row temporary seed was measured and fully removed.
- **Leads UI polish (merged at `c24f819`, 2026-11-15):** sliding People/Companies pill, click-to-edit lead/company table cells with optimistic saves, circular contact avatars (initials plus a deterministic pastel tone), user-selectable rainbow folder colors including brown (filled icon when collapsed, outline when open, no dot; stored in `folders.color` by migrations `20261115165000_folder_color.sql` and `20261115172000_folder_color_brown.sql`, both applied to the linked project), gray table row and column separators, a 150ms folder expand/collapse slide, compact headers with search in the title row, member counts beside each list in the sidebar (the header count was removed), and faster tab switching (server redirect removed, client-side `list_id` canonicalization, 30s `staleTimes`). It replaces the per-row 3-dot menus with a leading checkbox column and a selection bar (count, inline actions, clear) that supports Edit for one row, bulk Delete, and Add to list / Remove from List through `/api/{leads,companies}/bulk`; company tags are edited inline in the Custom tags cell. Lint, typecheck, **380 tests in 31 files**, and build pass locally, and the production run verified the inline tag flow 8/8.
- **M3 Templates (merged at `c24f819`, verified on production 2026-11-15; Ben's UI revision applied):**
  - Pure modules `lib/templates/{types,schema,render,body,format,sample,open-rate}.ts`: the `{{attribute|fallback}}` renderer (six attributes, linear `indexOf` scan, unresolved reporting), shared Zod schemas (the HTML body must contain text or an image), HTML text/content helpers, the created-date formatter, the built-in sample lead, and the open-rate aggregator.
  - `lib/supabase/templates.ts` (template CRUD and four-hop batched open-rate hydration), plus `template_not_found` / `template_in_use` in `lib/supabase/pg-errors.ts` and `lib/api/error-copy.ts`.
  - Owner-gated `/api/templates` (GET/POST), `/api/templates/:id` (PATCH/DELETE, 409 when a sequence step uses the template), and stateless `/api/templates/preview` (POST).
  - `/sequences/templates` is a relaxed name/subject/created list with **Email template** and **Created** column titles and gray horizontal rules between rows (no column lines, no 3-dot menu) where the whole row links into editing (chevron), plus dedicated `/sequences/templates/new` and `/sequences/templates/[id]` pages built around a TipTap email composer: subject row, bold/italic/underline/lists/link/image toolbar, rich body, and an **Insert attribute** popover with an optional fallback per attribute. The edit page also owns Delete. No preview in the editor; the sequence wizard previews rendered emails in M5.
  - `components/templates/**`; TipTap (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-image`) added.
  - No migration: the `templates` table already exists and the open-rate indexes are deferred to M4.
-  - Local checks: lint, typecheck, **380 tests in 31 files**, and build pass; unauthenticated APIs return 401 and `/sequences/templates` redirects to `/login`. The production run passed 25/25 checks covering the tab titles, the compact header, the Email template/Created titles with the name/subject/created/chevron row, composer formatting, attribute insert, image insert, HTML persistence, row-link edit, delete from the editor, and the 375px layout.
- **M4 sending engine and Settings (uncommitted working tree, 2026-11-15; live Gmail verification deferred to M5):**
  - Migration `20261115190000_m4_sending_engine.sql` (applied to the linked project): message mailbox/to_email/rendered body/claimed_at/reconcile columns, a tracking-token default, `events.source_message_id`, claim indexes, unique event/suppression keys, and the `claim_due_message()` RPC (service-role only).
  - Engine `lib/engine/**` (retry, time-window, render, preflight, send, reconcile, after-send), `app/api/cron/tick/route.ts`, the poll upgrade (`lib/poll/**`, `lib/spike/check-mailbox.ts`, `/api/cron/poll`), and the open pixel (`app/api/t/o/[token]`, `lib/tracking/**`).
  - `lib/gmail/mime.ts` now sends multipart/alternative (plain text + HTML); `sendMessage` accepts an optional `threadId` for M6.
  - Settings repositories and schemas (`lib/supabase/{messages,enrollments,settings,suppression,tracking}.ts`, `lib/settings/**`), owner-gated APIs (`/api/settings`, `/api/mailboxes/:id`, `/api/suppression`), and rebuilt Mailboxes/Suppression/Defaults pages under `components/settings/**`. Mailbox connect is owner-gated; the OAuth callback lands on `/settings`; `/spike` still works.
  - Deferred to M5 by Ben: the `/u/<token>` opt-out link/page, the `include_optout` line, and live Gmail send/reply/bounce verification.
  - Review hardening: network/timeout/408/5xx sends are ambiguous (reconciled, never resent), 429 retries, 401/permission 403 pause; next-step creation is an idempotent upsert keyed on `(enrollment_id, step_id)`; `messages.after_send_pending` is resumed by the tick; completed-enrollment replies record events; “stop” matching is stricter; weekend scheduling is avoided. Migration `20261115200000_m4_engine_hardening.sql` is applied to the linked project.
  - Local checks: lint, typecheck, **525 tests in 39 files**, and build pass; seeded engine check 12/12; runtime check 17/17; zero residue and settings restored.
- Feature deep dives: `Core Documentation/docs/reference/gmail-oauth.md`, `auth.md`, `demo-site.md`, and `sending-engine.md`.

## What does not exist yet

- **M5–M8 features.** No sequences UI, inbox, engagement, finder, AI personalization, or opt-out page. The M4 sending engine, poll application, pixel, and Settings exist but have not been exercised against Gmail; live send, stop-on-reply, bounce, and retry verification is deferred to M5. Polling now writes events, updates enrollments, and adds suppression.
- **M1 verification is complete.** Owner login, non-owner rejection, disabled signups, unauthenticated redirects/401s, nav expansion, pinned Settings, sub-page column, Inter, brand color, and logo were verified on production on 2026-11-15. The `/spike` console is still temporary and requires the owner session.
- **M2 verification is complete.** An authenticated Playwright run against production passed all 22 M2 interactions and the 5,000-lead pagination/search check; test data was removed with zero residue. M0 production checks remain.
- shadcn/ui and TanStack Table v8 are installed for M2. Inter is loaded by M1 (since swapped from Outfit); no other typefaces are used.
- No **M0 production** runtime evidence: the M0 checks passed locally, and the production mailbox round trip and day-8 token check have not run.

## Last stopping point

Work to date:

1. Next.js 16.4.6 App Router scaffold completed with Tailwind v4, ESLint, TypeScript, and Vitest.
2. Gmail adapter, crypto modules, Supabase helpers, spike schemas, and the `/spike` console implemented.
3. M0 migration applied to the linked Supabase project.
4. 161 tests across 12 files; `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` pass locally.
5. Local smoke test: `/spike` returns 200 with the unlock form; `/api/mailboxes`, `/api/spike/check`, and a wrong unlock key return 401.
6. Documentation reorganized into `Core Documentation/`; `README.md` now lives at the repository root as a trimmed overview; root `CLAUDE.md` shim added; Gmail deep dive written.
7. Alongside the local M0 work, automatic reply/bounce polling was added: a shared `checkMailbox` module, `POST /api/cron/poll` authenticated with `CRON_SECRET`, and a self-refreshing `/spike` page. The suite grew to 161 tests in 12 files after the cursor-slice and auth tests.
8. Pre-merge review fixed record-level history cursor progress, the expired-cursor sweep, and ambiguous-send handling. The branch was then merged to `main` with `--no-ff` (`4dba866`) and pushed; the branch is kept at `ea6d6c7`. Both OAuth and the M0 round trip (send, reply, bounce) were verified locally on 2026-11-15. No production deploy or day-8 check yet.
9. Implemented and merged M1: Supabase Auth server client and `lib/auth/`, root `proxy.ts`, login route, authenticated route group, app shell/nav, Outfit and `#229DC8` theme, the auth deep dive, and the M1 grants-hardening migration. M1 merged to `main` at `59f7e88`. Local lint, typecheck, 161 tests in 12 files, and build pass; unauthenticated redirects/401s were exercised locally. Browser and production verification remain.
10. Merged the browser-review refinements at `e589349` (nav hover-only expansion with smoother motion, narrower rail, constant logo size, gray active-page tint, email/sign-out moved) and the git workflow at `a2b6393` (user-only git guard plus a mandatory `feature-dev:code-reviewer` pass in `/git-main`). Favicons added; README now lives at the repository root; the guard skips background transcript entries.
11. Implemented M2 and merged it to `main` (`8366177`, with field/column fixes merged at `c5447e4`): list-scoped People and Companies pages; folder/list/member/lead/company/tag APIs; audience repositories and pure modules; shadcn/ui + TanStack Table v8; the M2 index migration applied to the linked project; and the Inter theme, segmented Leads sub-nav, and searchable folder picker. The code-reviewer pass found no blockers; local lint, typecheck, 285 tests in 24 files, and build pass. Unauthenticated APIs return 401 and `/leads` redirects to `/login`; a PostgREST join/search smoke test passed; a 5,000-row seed measured 193ms page 1 / 85ms last page / 95ms search and was deleted with zero residue. An authenticated Playwright run against the local dev server (temporary admin-minted owner session, no password) passed all 22 M2 interactions after fixing blank optional fields and the "Company name" header.
12. Verified M2 on the deployed Vercel app on 2026-11-15 with the same authenticated Playwright suite: all 22 interactions passed, and a temporary 5,000-lead seed rendered page 1 (50 rows) in 1.28s and page 100 in 1.03s, with search and no-match states working. Every seeded row/list/folder and all checklist test data were deleted with zero residue, and the temporary session was revoked. **M2 is complete.**
13. Verified M1 on production on 2026-11-15: owner email/password login succeeded in a headed browser; a temporary non-owner account was rejected and deleted; signups are disabled and a public signup attempt returned 422; unauthenticated pages/APIs redirect/401; nav expands 64→176px, Settings is pinned, sub-page links render, and the mobile drawer opens; Inter, `#229DC8`, and the logo were verified. **M1 is complete.** Only M0's production mailbox round trip and day-8 token check remain.
14. Polished the Leads screens in the working tree: the People/Companies pill slides, text cells are click-to-edit with optimistic saves, folders have a Color submenu (stored in the new `folders.color` column; automatic id-hash fallback), row and column separators are gray, folders slide open and closed, and tab switching drops the server redirect and uses a 30s client-router cache. Migration `20261115165000_folder_color.sql` is applied to the linked project. Lint, typecheck, **301 tests in 25 files**, and build pass; the code is uncommitted and not browser- or production-verified.
15. Implemented M3 (Templates) in the working tree: the pure `{{attribute|fallback}}` renderer with six-attribute resolution and unresolved reporting, shared schemas, HTML body helpers, the open-rate aggregator and four-hop batched hydration, template CRUD and preview APIs, the `/sequences/templates` list, and dedicated create/edit pages. Ben then revised the UI: the list shows only Name and Created, and the editor is a single TipTap email composer (subject, formatting, link/image insert, attribute insert) with no preview — attribute preview moves to the sequence wizard. No migration was needed. Lint, typecheck, **370 tests in 31 files**, and build pass; unauthenticated boundaries return 401/redirect; an authenticated Playwright run (temporary session, cleaned up) passed 16/16 checks. Uncommitted and not production-verified.
16. Refined the Leads screens: collapsed folders use a filled color icon and expanded ones an outline, the folder dot is removed, brown joins the palette (migration `20261115172000_folder_color_brown.sql` applied), contact avatars with stable initials/tone sit beside names, and the page header is compact with the count beside the list name and search in the title row. Lint, typecheck, **361 tests in 29 files**, and build pass; uncommitted, not browser- or production-verified.
17. Replaced the People/Companies per-row 3-dot menus with a leading checkbox column and a selection bar: "N selected", inline actions (Edit for one person; Edit and Tags for one company; bulk Delete; Add to list / Remove from list), and a clear button. Selection is page-scoped and the server page keys the workspace by list, search, and page so it resets on navigation. New owner-gated bulk endpoints handle delete and list membership in one request. Lint, typecheck, **377 tests in 31 files**, and build pass; uncommitted, not browser- or production-verified (the local dev server needs owner login).
18. Refined the templates list: gray horizontal rules now separate rows (`divide-y divide-gray-200`, no column rules), and the line under each template name shows the subject rather than the body opening. Lint, typecheck, **377 tests in 31 files**, and build pass; uncommitted, not browser- or production-verified.
19. Gave People, Companies, and Templates a shared single-line page header — title and context, search, and the add button on one row — with a gray bottom rule and spacing before the table/list. The Companies no-list header and the loading skeletons match. Lint, typecheck, **377 tests in 31 files**, and build pass; uncommitted, not browser- or production-verified.
20. Added **Email template** and **Created** column titles to the templates list, aligned the date in a fixed-width column beneath its title, and restored the subject under the template name after the file had reverted to the body preview. Lint, typecheck, **377 tests in 31 files**, and build pass; uncommitted, not browser- or production-verified.
21. Fixed the People search placeholder cut-off: 12px placeholder text, release of the unused right padding while the search is empty, and a `sm:w-72` search width. Verified in the authenticated browser at 1440px and 800px: 230px of text in 242px of content. Lint, typecheck, **377 tests in 31 files**, and build pass; uncommitted and not production-verified.
22. Removed the template count from the Templates header (it now reads only **Templates**) and restored the subject under each template name after the untracked file reverted to the body preview a second time. Verified in the authenticated browser; lint, typecheck, **377 tests in 31 files**, and build pass; uncommitted and not production-verified.
23. Changed the Button `default` variant from black primary to the Gatherer turquoise (`bg-brand`), keeping `brand` as an alias. Save and non-destructive confirm buttons are now turquoise; destructive/outline/secondary/ghost/link are unchanged. Verified the template editor Save computes to `rgb(34, 157, 200)`; lint, typecheck, **377 tests in 31 files**, and build pass; uncommitted and not production-verified.
24. Merged the M3 Templates work and the Leads/Companies polish to `main` with `--no-ff` at `c24f819` (branch `m3-templates-and-leads-polish-2026-11-15-182643`, kept). The mandatory `feature-dev:code-reviewer` pass found no blockers; its one Medium finding (docs claiming the subject while the code showed the body opening) was resolved by Ben choosing the subject and a follow-up commit `db6f081`. A follow-up commit `8e34c77` records the public demo-site plan. Lint, typecheck, **380 tests in 31 files**, and build pass on the merged tree.
25. Verified M3 on the deployed Vercel app on 2026-11-15 with authenticated Playwright runs: **25/25** M3 checks on `main` (tab titles on nine routes, list and row layout, composer formatting/link/image/attribute insert, HTML persistence, edit, delete, 375px) and **8/8** for the Companies inline-tag cell. Unauthenticated `/api/templates` returns 401 and `/sequences/templates` redirects to `/login`. All test data was removed and the temporary sessions were revoked. **M3 is complete.**
26. Implemented M4 in the working tree: the additive migration and `claim_due_message()` RPC (applied to the linked project), the tick engine (claim, preflight, multipart HTML send, retry/reconcile, after-send), the poll upgrade (events/enrollments/suppression/cancellation, whole-word “stop”), the open pixel, and the Settings APIs and pages (mailboxes, suppression, defaults) with owner-gated mailbox routes. Per Ben, the opt-out link/page and live Gmail verification are deferred to M5. The mandatory reviewer found a double-send path (network errors classified retryable) and hardening gaps; all were fixed, and migration `20261115200000_m4_engine_hardening.sql` was applied with Ben's approval. Lint, typecheck, **525 tests in 39 files**, and build pass; seeded engine check 12/12 and runtime check 17/17 with zero residue. Uncommitted; live-send criteria remain pending.

## Next actions (in order)

1. On production, unlock `/spike` and connect both mailboxes once. That connect is authoritative and restarts the 8-day token window; do not reconnect either mailbox afterwards.
2. Repeat the M0 round trip on production (send, reply, bounce) and confirm the automatic poll records them. Confirm Supabase's `gatherer-poll` job points at the production URL every five minutes and check `cron.job_run_details` for 200s.
3. On day 8 or later after the production connect (earliest 2026-11-23 if connected on 2026-11-15), run Test refresh token for both mailboxes and confirm `refresh_ok: true` with `age_days > 7`. Only then is M0 done.
4. Review the M4 work with `/git-branch`, then `/git-main`; deploy and confirm `/api/cron/tick` responds to the cron secret on production. The live send, stop-on-reply, bounce, and retry sign-off happens during M5 (the first real sequence), per Ben's decision.
5. Build M5 (Sequences UI): the all-sequences table, the 4-stage wizard, launch/enroll/message creation, and the live M4 sign-off with a real 3-step sequence to test addresses. The opt-out link/page and `include_optout` line also land here.
6. After M4–M8 and MVP acceptance, build the public demo site (spec §1.6, `docs/reference/demo-site.md`): a separate Vercel project with `DEMO_MODE`, no production Supabase project or secrets, fictional fixtures with per-browser state, sending/mailbox/cron/pixel/opt-out disabled, no visitor storage, `noindex`; then run the isolation checklist and share the link.

## Blockers and risks

- **OAuth exercised locally only:** local consent, scopes, and the unverified-app warning worked. The production callback is registered but has not been exercised against this code.
- **Lehigh admin policy:** the Lehigh Workspace may block the OAuth app with `admin_policy_enforced`; the checklist says the address allows OAuth. Confirm both mailboxes are `active` on the production connect.
- **Redirect URI mismatch (resolved locally 2026-11-15):** the localhost URI is now registered and local consent succeeds. Local and production must each use their own origin, because the OAuth state cookie is host-scoped; the connect route refuses a mismatched origin in development with an actionable error.
- **Token key immutability:** `TOKEN_ENCRYPTION_KEY` must never change after the first mailbox connects. A change pauses both mailboxes and forces reconnection.
- **Shared database between local and production:** both environments use the same linked Supabase project, so a connect from either overwrites the same `mailboxes` row and resets `token_issued_at`. The production connect is the authoritative one for sign-off; do not repeat it before day 8, or the survival evidence is lost.
- **M0 production verification still pending:** M1 and M2 are verified on the deployed app, but the M0 production mailbox connect/round trip and the day-8 token check have not been recorded.
- **Schema drift risk:** the applied schema is only reproducible if the migration files are committed. Avoid dashboard edits; use `supabase db diff -f` if any are made.
- **Table privileges:** the M1 hardening migration `20261115120000_m1_auth_hardening.sql` is applied to the linked project. `has_table_privilege` confirms `authenticated` has SELECT only on app tables (no access to `app_owner`), `anon` has no access, and no write grants remain. M1 sign-off is recorded; keep this check when privileges change.
- **M1 proxy is optimistic only:** `proxy.ts` redirects and returns 401, but service-role writes bypass RLS. `app/(app)/layout.tsx` calls `requireOwner()`, and every mutating route handler and Server Action must re-check the owner. Do not treat the proxy as the authorization boundary.
- **Auth response caching:** `lib/supabase/server.ts` captures the `@supabase/ssr` 0.12.7 `setAll` second `headers` argument and exposes `applyAuthResponseHeaders()`; `proxy.ts` applies them directly and marks its responses `no-store`. Next's Server Action responses already carry no-cache headers.
- **M1 is production-verified:** owner login, non-owner rejection, disabled signups, unauthenticated boundaries, nav, and theme were verified on 2026-11-15.
- **Hunter pricing:** API-only pricing for ~200 lookups/month is still unconfirmed (spec open item 1); the provider interface keeps this swappable.
- **Milestone definition:** each milestone is done only when verified on the deployed production app.

## Session log

| Date | Session summary |
|---|---|
| 2026-11-14 | Authored initial schema migration; added logo; created `CLAUDE.md`, `architecture.md`, `changelog.md`, `project_status.md`, `reference_docs.md`. Stopped before scaffolding the app. |
| 2026-11-14 | Added `/git-acp` and `/change-docs` commands; pointed `origin` at lowercase `benkronfeld/gatherer`; corrected stale untracked-file notes. Stopped before scaffolding the app. |
| 2026-11-14 | Added the Secret Blocker hook and the Code Reviewer subagent; documented both in `CLAUDE.md` and `changelog.md`. Stopped before scaffolding the app. |
| 2026-11-14 | Split `/git-acp` into `/git-branch` (create or reuse a milestone/feature branch, commit, push) and `/git-main` (audit the branch against spec §1.6, then merge to `main` and delete it). Stopped before scaffolding the app. |
| 2026-11-14 | Removed the local git-command and review tooling; `/change-docs` remains. Stopped before scaffolding the app. |
| 2026-11-15 | Added the `/git-branch` and `/git-main` commands: change-named branches with a date-time suffix, pre-merge review, branch kept after merge. Added `README.md`. Next.js App Router scaffold added to the working tree (uncommitted). |
| 2026-11-15 | Implemented the M0 Gmail spike: Gmail adapter, AES-256-GCM token encryption, spike gate, `/spike` console, M0 routes, and the `m0_spike` migration. Added 124 tests; lint, typecheck, tests, and build pass locally. Reorganized docs into `Core Documentation/`, moved README to the root, added the Gmail OAuth deep dive, and corrected checklist D.6/G. Nothing committed; no runtime verification yet. |
| 2026-11-15 | `/git-main` now merges only the newest `/git-branch` branch (or an explicitly named one); it no longer falls back to the checked-out branch. |
| 2026-11-15 | Fixed the pre-merge blockers: record-level history cursor progress, a safe expired-cursor sweep, and ambiguous-send handling in the console. Added cursor-slice tests. |
| 2026-11-15 | Merged the M0 branch to `main` (`4dba866`); branch kept at `ea6d6c7`. Moved `README.md` into `Core Documentation/` and removed setup and application-run instructions. |
| 2026-11-15 | Started M1 on branch `m1-auth-shell-nav-2026-11-15-021016`: single-owner Supabase Auth (`lib/auth/`, server client, cookie options), root `proxy.ts`, `/login`, the authenticated route group, app shell/nav, Outfit and `#229DC8` theme, the auth deep dive, and the M1 grants-hardening migration. Local and production verification pending. |
| 2026-11-15 | Integrated M1: auth/proxy/login, app shell/nav, Outfit theme, auth deep dive, and the grants-hardening migration. Lint, typecheck, 161 tests in 12 files, and build pass; unauthenticated redirects and 401s verified locally. Not committed or deployed. |
| 2026-11-15 | Applied the M1 auth hardening migration to the linked project. `has_table_privilege` confirms authenticated SELECT only, no writes, and no anon access. |
| 2026-11-15 | Merged M1 to `main` (`59f7e88`). Browser-review refinements (gray active-page tint, smoother hover-only nav, constant logo size, narrower rail, sign-out on Settings) and the user-only git guard merged at `e589349`. README moved back to the repository root. |
| 2026-11-15 | Made `feature-dev:code-reviewer` mandatory in `/git-main` and fixed the git guard to skip background transcript entries so a reviewer hand-back cannot revoke approval mid-run; merged at `a2b6393`. |
| 2026-11-15 | Merged M2 (Leads and Companies) to `main` at `8366177`: list-scoped People/Companies pages, folder/list/member/lead/company/tag APIs, shadcn/ui + TanStack Table v8, M2 indexes, Inter theme, segmented Leads sub-nav, and searchable folder picker. Code-reviewer passed; 285 tests in 24 files, lint, typecheck, and build pass. Not deployed; authenticated browser checks pending. |
| 2026-11-15 | Ran an authenticated Playwright M2 checklist against the local dev server (temporary admin-minted owner session, all test data cleaned up). All 22 checks passed after fixing two issues: blank optional Company/Job title/Location/Size fields were rejected by the shared Zod schemas, and the Companies header read "Company" instead of "Company name". Fixes merged at `c5447e4`. Production verification pending. |
| 2026-11-15 | Implemented M2 (Leads and Companies) in the working tree: list-scoped People and Companies pages, folder/list/member/lead/company/tag APIs, audience repositories, shadcn/ui + TanStack Table v8, and the M2 index migration applied to the linked project. 275 tests in 23 files; lint, typecheck, build pass; unauthenticated APIs 401 and `/leads` redirects to login; PostgREST join/search smoke and a cleaned-up 5,000-row timing passed. Uncommitted; no authenticated browser check or deploy. |
| 2026-11-15 | Verified M2 on the deployed Vercel app with an authenticated Playwright run: 22/22 M2 interactions passed, plus a 5,000-lead pagination/search check (page 1 1.28s, page 100 1.03s). All test data was deleted with zero residue and the temporary session revoked. **M2 complete.** |
| 2026-11-15 | Verified M1 on production: owner email/password login succeeded; a temporary non-owner account was rejected and deleted; signups are disabled and a public signup attempt returned 422; unauthenticated pages/APIs redirect/401; nav expands 64→176px, Settings is pinned, sub-page links render, mobile drawer opens; Inter and `#229DC8`/logo verified. **M1 complete.** M0 production/day-8 remains. |
| 2026-11-15 | Added uncommitted Leads UI polish: sliding People/Companies pill, click-to-edit lead/company cells, user-selectable rainbow folder colors (new nullable `folders.color`, migration applied to the linked project), gray row and column separators, animated folder expand/collapse, and faster tab switching (client-side `list_id` canonicalization, `staleTimes`, mirrored loading skeleton). Lint, typecheck, 301 tests in 25 files, and build pass. Code not committed, browser-checked, or deployed. |
| 2026-11-15 | Implemented M3 (Templates) in the working tree: pure renderer/schemas/body/open-rate modules, template CRUD and preview APIs, and the templates list plus dedicated editor pages. Ben revised the UI to a Name/Created list and a single TipTap email composer with no preview (attribute preview moves to the sequence wizard). 370 tests in 31 files; lint, typecheck, build pass; an authenticated Playwright run passed 16/16 checks with the temporary session revoked and no residue. Uncommitted; M3 is not production-verified. |
| 2026-11-15 | Refined the uncommitted Leads UI: filled folder icon when collapsed and outline when open, removed the folder dot, added brown (migration `20261115172000_folder_color_brown.sql` applied to the linked project), circular contact avatars from stable record-id hashes, and compact headers with search in the title row and the count beside the list name. Lint, typecheck, 361 tests in 29 files, and build pass. Not committed, browser-checked, or deployed. |
| 2026-11-15 | Added row selection and bulk actions to People/Companies (leading checkbox column, inline selection bar, bulk delete and list membership through new owner-gated bulk endpoints), changed the templates row to show the subject with gray row dividers, and gave People, Companies, and Templates a single-line page header with a gray bottom rule. Lint, typecheck, 377 tests in 31 files, and build pass. Uncommitted; not browser- or production-verified. |
| 2026-11-15 | Added Email template and Created column titles to the templates list, fixed the created column width so dates align under the title, and restored the subject line under each template name. Lint, typecheck, 377 tests in 31 files, and build pass. Uncommitted; not browser- or production-verified. |
| 2026-11-15 | Fixed the cut-off People search placeholder: scoped 12px placeholder text, released the empty state's unused right padding, and widened the search to `sm:w-72`. Measured in the authenticated browser at 1440px and 800px. Lint, typecheck, 377 tests in 31 files, and build pass. Uncommitted; not production-verified. |
| 2026-11-15 | Made the Templates header read only "Templates" and restored the subject under each template name (the untracked file had reverted to the body preview again). Verified in the authenticated browser; lint, typecheck, 377 tests in 31 files, and build pass. Uncommitted; not production-verified. |
| 2026-11-15 | Merged the M3 Templates work and the Leads/Companies polish to `main` with `--no-ff` at `c24f819` (branch kept). The mandatory reviewer found no blockers; the one Medium docs/code mismatch was resolved in Ben's favor (subject) with `db6f081`. Lint, typecheck, 380 tests in 31 files, and build pass. M3 is merged; production verification pending. |
| 2026-11-15 | Fixed the three non-blocking review findings: template-list paging past the 1,000-row cap, `withRates: false` on the Templates page so it skips unused open-rate queries, and bulk-delete counts that only include rows which actually existed. A Playwright run seeded 1,005 templates and verified the API and page (5/5), and the M3 checklist passed 25/25 plus inline company tags 8/8. Lint, typecheck, 380 tests in 31 files, and build pass. Merged to `main` at `756c2e7`; branch kept. |
| 2026-11-15 | Verified M3 on the deployed Vercel app: the authenticated production suite passed 25/25 M3 checks (tab titles, list/row layout, composer formatting/link/image/attribute insert, HTML persistence, edit, delete, 375px) and 8/8 Companies inline-tag checks. Unauthenticated API 401 and page redirect confirmed; test data removed and temporary sessions revoked. **M3 complete.** |
| 2026-11-15 | Changed the Button `default` variant from black to the Gatherer turquoise so every primary button (Save, non-destructive confirms, future defaults) matches the brand; destructive and outline styles are unchanged. Verified the computed color in the authenticated browser. Lint, typecheck, 377 tests in 31 files, and build pass. Uncommitted; not production-verified. |
| 2026-11-15 | Implemented M4: claim RPC migration (applied), tick engine, poll upgrade (events/enrollments/suppression), open pixel, and Settings (mailboxes, suppression, defaults). Live Gmail verification and the opt-out page are deferred to M5 by Ben. Lint, typecheck, 520 tests in 39 files, and build pass; seeded engine check 12/12 and runtime check 17/17 with zero residue. Uncommitted. |
