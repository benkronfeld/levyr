# Project Status

> **Purpose:** Track milestones achieved, current progress, and the last stopping point so any session can resume without re-deriving state.
>
> **Scope:** Milestone status, what exists versus what is only specified, blockers, and the concrete next actions. Design detail lives in `architecture.md`; change history lives in `changelog.md`.
>
> **Maintenance:** Update the snapshot date and the affected sections at the end of any work session, and whenever a milestone or checklist item changes. "Done" means verified on the deployed Vercel app (spec §1.6), not locally.

**Snapshot:** 2026-11-15
**Phase:** M2 merged to `main` — not deployed; M0/M1/M2 production verification pending
**Branch:** `main` at `c5447e4` (M1 merge `59f7e88`; nav refinements `e589349`; mandatory-reviewer workflow `a2b6393`; M2 merge `8366177`; M2 field/column fixes `c5447e4`). The M0/M1/M2 work branches are kept.

## Milestones

| Milestone | Scope | Status |
|---|---|---|
| Setup | Accounts, secrets, Supabase, Google Cloud, Vercel, scheduler | **Complete** for infrastructure (checklist A–G, with D.6 and the shadcn/ui part of G corrected; section I exit criteria still unticked) |
| M0 | Gmail connection spike — OAuth both mailboxes, send, reply detection, bounce, token survival | **In progress** (criteria 1–4 verified locally on 2026-11-15; production repeat and day-8 check pending) |
| M1 | Auth, layout, nav, Inter theme | **In progress** (merged to `main`; local automated checks pass; browser and production verification pending) |
| M2 | Leads and Companies | **In progress** (merged to `main`; local automated/DB checks pass; browser/deploy pending) |
| M3 | Templates | **Not started** |
| M4 | Scheduler and sending engine + Settings | **Not started** |
| M5 | Sequences UI | **Not started** |
| M6 | Inbox and Engagement | **Not started** |
| M7 | Finder | **Not started** |
| M8 | DeepSeek personalization | **Not started** |
| MVP complete | M0–M8 + one real sequence + a week of clean runtime + spend < $49/mo | **Not started** |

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
| 1 | Only Ben's account can log in with email and password; signups are disabled; unauthenticated page and API requests are rejected | **Local automated checks pass.** Unauthenticated pages redirect to `/login?next=...`; protected APIs return JSON 401; `/login` renders; the callback and cron stay public. Owner/non-owner sign-in and production remain unverified. |
| 2 | Left nav collapses to icons, expands on hover/focus, Settings gear at the bottom, sub-page column renders | **Implementation complete; build passes.** Browser interaction check pending. |
| 3 | Inter (300/400/500/600/700) loads via `next/font/google`; `#229DC8` accent; logo in place | **Implementation complete; build passes.** Inter and the theme tokens are configured; browser visual check and production pending. |

M1 is **not done**: every item must pass on the deployed Vercel app, and no deploy or production check has been recorded.

### M2 criteria (spec §1.6)

| # | Criterion | Evidence state |
|---|---|---|
| 1 | Create/rename/delete folders and lists (people and companies, kept separate); unfiled lists display | **Implemented locally.** Folder/list API and dialogs; trees are type-scoped; unfiled lists render in their own group. No authenticated browser check. |
| 2 | Add lead and Add company pop-ups validate with Zod and save; duplicate email rejected with a clear message | **Implemented locally.** Forms and handlers share the Zod schemas; `duplicate_email` returns 409 with a clear message. Local tests pass; no authenticated save check. |
| 3 | A lead can belong to multiple lists; tables show the specified columns; search filters live | **Implemented locally.** `list_ids` membership, the People/Companies columns, and debounced server-side search. A direct PostgREST smoke test of the joins and comma/`%` search passed; no browser check. |
| 4 | Tags can be created and applied to companies; tag column renders | **Implemented locally.** `/api/tags` get-or-create, company tag POST/DELETE, and the tag column. `tags_name_lower_key` enforces case-insensitive uniqueness. No browser check. |
| 5 | Tables stay usable with 5,000 leads (pagination or virtualization) | **Local query evidence only.** A temporary 5,000-row seed measured page 1 at 193ms, the last page at 85ms, and search at 95ms; all rows/lists/folders were then deleted with zero residue. Not re-run on the deployed app. |

M2 is **not done**: no authenticated browser check and no Vercel deploy of M2 have been recorded.

## What exists

- `gatherer-project-spec.md` — complete product and engineering design.
- `gatherer-setup-checklist.md` — infrastructure steps, now with the false D.6/G claims corrected.
- `README.md` at the repository root; the living docs live in `Core Documentation/`.
- Supabase project linked; `supabase/config.toml` committed.
- Initial schema migration `20261114052317_initial_schema.sql` applied to the linked project.
- M0 migration `20261115054837_m0_spike.sql` applied: `mailboxes.token_issued_at` and the temporary `spike_sends` table.
- `.env` populated locally; `.env.example` committed; Vercel and Supabase Vault configured per checklist.
- Google OAuth client, Hunter, DeepSeek, and Tavily accounts/keys provisioned (checklist).
- Scheduler jobs created in Supabase (checklist F). `POST /api/cron/poll` now exists and is called every five minutes; `POST /api/cron/tick` still arrives in M4.
- Caveman logo in `public/`.
- Local Claude Code tooling in `.claude/`: the `/change-docs`, `/git-branch`, and `/git-main` commands, plus the user-only git guard (`.claude/hooks/git-guard.mjs`, registered in the git-ignored `.claude/settings.local.json`). `.claude/settings.json` is empty.
- Next.js 16.4.6 App Router scaffold and M0/M1/M2 code merged to `main` (M0 `4dba866`, M1 `59f7e88`, M2 `c5447e4`) but not production-verified:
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
- **M2 merged to `main` (merge `c5447e4`), not deployed:**
  - List-scoped People (`/leads`) and Companies (`/leads/companies`) pages behind `requireOwner()`, each a server page that resolves the list tree and one page of rows, plus a client workspace.
  - Audience repositories `lib/supabase/{folders,lists,leads,companies,tags}.ts` and `lib/supabase/pg-errors.ts`; pure modules `lib/{lists,leads,companies}/**`, `lib/api/{owner,responses}.ts`, `lib/pagination.ts`, `lib/validation/url.ts`, and `lib/utils.ts`.
  - Owner-gated route handlers: `/api/folders`, `/api/lists`, `/api/lists/:id/members`, `/api/leads`, `/api/companies`, `/api/companies/:id/tags`, and `/api/tags`.
  - shadcn/ui primitives (hand-copied) and TanStack Table v8; `components.json`; `components/common/`, `components/lists/`, `components/leads/`, `components/companies/`, and `components/ui/`.
  - Migration `20261115140000_m2_indexes.sql` — indexes only, no table/RLS/grant changes — applied to the linked project on 2026-11-15.
  - Local checks: lint, typecheck, **285 tests in 24 files**, and build pass. Unauthenticated APIs return 401 and `/leads` redirects to `/login`; a direct PostgREST smoke test of the lead/company joins and comma/`%` search passed; a 5,000-row temporary seed was measured and fully removed. **No authenticated browser check and no deploy of M2.**
- Feature deep dives: `Core Documentation/docs/reference/gmail-oauth.md` and `Core Documentation/docs/reference/auth.md`.

## What does not exist yet

- **M3–M8 features.** No templates, sequences UI, `/api/cron/tick`, sending engine, inbox, engagement, finder, AI personalization, tracking pixel, or opt-out endpoint. Polling records on `spike_sends` only; it does not yet write `events`, update enrollments, or touch suppression.
- **M1 verification.** The M1 code is merged to `main` and passes local lint/typecheck/test/build (the current suite runs 285 tests in 24 files); the unauthenticated boundary was exercised against the dev server. Browser interaction checks (nav expand, active-page tint, Inter, logo, favicons) and the deployed checks remain. The `/spike` console is still temporary and is not the real auth boundary; it now also requires the owner session.
- **M2 verification.** M2 is merged to `main` and passes local lint/typecheck/test/build, but no authenticated browser check (folder/list CRUD, lead/company save, duplicate-email message, tags, search, pagination, list-delete warning) and no deployed check has been recorded.
- shadcn/ui and TanStack Table v8 are installed for M2. Inter is loaded by M1 (since swapped from Outfit); no other typefaces are used.
- No **production** runtime evidence: the M0 checks passed locally, but this code is not deployed, and the day-8 token check has not run.

## Last stopping point

Work to date was written and verified only by local checks:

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
11. Implemented M2 and merged it to `main` (`8366177`, with field/column fixes merged at `c5447e4`): list-scoped People and Companies pages; folder/list/member/lead/company/tag APIs; audience repositories and pure modules; shadcn/ui + TanStack Table v8; the M2 index migration applied to the linked project; and the Inter theme, segmented Leads sub-nav, and searchable folder picker. The code-reviewer pass found no blockers; local lint, typecheck, 285 tests in 24 files, and build pass. Unauthenticated APIs return 401 and `/leads` redirects to `/login`; a PostgREST join/search smoke test passed; a 5,000-row seed measured 193ms page 1 / 85ms last page / 95ms search and was deleted with zero residue. An authenticated Playwright run against the local dev server (temporary admin-minted owner session, no password) passed all 22 M2 interactions after fixing blank optional fields and the "Company name" header. Production verification and the deployed 5k run remain.

## Next actions (in order)

1. Confirm Vercel has deployed `main` at `c5447e4` and open the deployed app.
2. Run the authenticated M2 browser checks: create/rename/delete folders and lists, add/edit/delete leads and companies, the duplicate-email message, tag create/apply, live search, pagination, the searchable folder picker, and the list-deletion warning. Confirm the five M2 criteria on the deployed app.
3. Re-run the 5,000-lead timing on the deployed app and delete every seeded row/list/folder, confirming zero residue.
4. Run the M1 browser checks on the same deploy: owner vs non-owner sign-in, safe `next`, nav hover/collapse, active-page tint, sub-page highlighting, Inter, logo, favicons, and `/spike` behind both the owner session and the spike gate.
5. On production, unlock `/spike` and connect both mailboxes once. That connect is authoritative and restarts the 8-day token window; do not reconnect either mailbox afterwards.
6. Repeat the M0 round trip on production (send, reply, bounce) and confirm the automatic poll records them. Confirm Supabase's `gatherer-poll` job points at the production URL every five minutes and check `cron.job_run_details` for 200s.
7. On day 8 or later after the production connect, run Test refresh token for both mailboxes and confirm `refresh_ok: true` with `age_days > 7`. Only then is M0 done. M1 and M2 are done only when their criteria pass on production.

## Blockers and risks

- **OAuth exercised locally only:** local consent, scopes, and the unverified-app warning worked. The production callback is registered but has not been exercised against this code.
- **Lehigh admin policy:** the Lehigh Workspace may block the OAuth app with `admin_policy_enforced`; the checklist says the address allows OAuth. Confirm both mailboxes are `active` on the production connect.
- **Redirect URI mismatch (resolved locally 2026-11-15):** the localhost URI is now registered and local consent succeeds. Local and production must each use their own origin, because the OAuth state cookie is host-scoped; the connect route refuses a mismatched origin in development with an actionable error.
- **Token key immutability:** `TOKEN_ENCRYPTION_KEY` must never change after the first mailbox connects. A change pauses both mailboxes and forces reconnection.
- **Shared database between local and production:** both environments use the same linked Supabase project, so a connect from either overwrites the same `mailboxes` row and resets `token_issued_at`. The production connect is the authoritative one for sign-off; do not repeat it before day 8, or the survival evidence is lost.
- **No deployed code verified:** `main` now contains M0, M1, and M2 at `c5447e4`, but the Vercel deployment and production behavior have not been checked, so no milestone can be signed off until they are.
- **Schema drift risk:** the applied schema is only reproducible if the migration files are committed. Avoid dashboard edits; use `supabase db diff -f` if any are made.
- **Table privileges:** the M1 hardening migration `20261115120000_m1_auth_hardening.sql` is applied to the linked project. `has_table_privilege` confirms `authenticated` has SELECT only on app tables (no access to `app_owner`), `anon` has no access, and no write grants remain. Re-check on production before M1 sign-off.
- **M1 proxy is optimistic only:** `proxy.ts` redirects and returns 401, but service-role writes bypass RLS. `app/(app)/layout.tsx` calls `requireOwner()`, and every mutating route handler and Server Action must re-check the owner. Do not treat the proxy as the authorization boundary.
- **Auth response caching:** `lib/supabase/server.ts` captures the `@supabase/ssr` 0.12.7 `setAll` second `headers` argument and exposes `applyAuthResponseHeaders()`; `proxy.ts` applies them directly and marks its responses `no-store`. Next's Server Action responses already carry no-cache headers.
- **M1 browser and production verification:** the code passes local automated checks and the unauthenticated boundary was exercised, but the nav/theme interactions, owner/non-owner login, and production behavior are not yet verified.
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
