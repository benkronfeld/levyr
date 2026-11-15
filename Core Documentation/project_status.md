# Project Status

> **Purpose:** Track milestones achieved, current progress, and the last stopping point so any session can resume without re-deriving state.
>
> **Scope:** Milestone status, what exists versus what is only specified, blockers, and the concrete next actions. Design detail lives in `architecture.md`; change history lives in `changelog.md`.
>
> **Maintenance:** Update the snapshot date and the affected sections at the end of any work session, and whenever a milestone or checklist item changes. "Done" means verified on the deployed Vercel app (spec §1.6), not locally.

**Snapshot:** 2026-11-15
**Phase:** M0 verified locally — production deploy and day-8 token check pending
**Branch:** `m0-gmail-connection-spike-2026-11-15-011025` (pushed; not merged to `main`)

## Milestones

| Milestone | Scope | Status |
|---|---|---|
| Setup | Accounts, secrets, Supabase, Google Cloud, Vercel, scheduler | **Complete** for infrastructure (checklist A–G, with D.6 and the shadcn/ui part of G corrected; section I exit criteria still unticked) |
| M0 | Gmail connection spike — OAuth both mailboxes, send, reply detection, bounce, token survival | **In progress** (criteria 1–4 verified locally on 2026-11-15; production repeat and day-8 check pending) |
| M1 | Auth, layout, nav, Outfit theme | **Not started** |
| M2 | Leads and Companies | **Not started** |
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
- Local Claude Code tooling in `.claude/`: the `/change-docs`, `/git-branch`, and `/git-main` commands. `.claude/settings.json` is empty.
- Next.js 16.4.6 App Router scaffold and M0 code committed on the M0 branch (not merged or deployed):
  - `app/` — root layout, a root page that redirects to `/spike`, the `/spike` console page, and the M0 route handlers.
  - `lib/` — `env.ts`; `crypto/` (token cipher, server key, spike gate); `cron/` (constant-time bearer auth); `gmail/` (OAuth, REST client, MIME, history, classifier, matcher, errors, types); `spike/` (gate, access-token cache, shared mailbox check, schemas); `supabase/` (service-role client, mailbox and spike-send data access).
  - Automatic reply/bounce polling at `/api/cron/poll` for every active mailbox; the `/spike` page also refreshes itself every minute.
  - Config: `next.config.ts` (Tailwind v4 through Turbopack), `eslint.config.mjs`, `tsconfig.json`, `vitest.config.mts`.
  - Scripts: `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `test:watch`. Vitest runs 130 tests in 8 files.
- Feature deep dive: `Core Documentation/docs/reference/gmail-oauth.md`.

## What does not exist yet

- **M1–M8 features.** No login or middleware, layout/nav shell, leads, companies, templates, sequences UI, `/api/cron/tick`, sending engine, inbox, engagement, finder, AI personalization, tracking pixel, or opt-out endpoint. Polling records on `spike_sends` only; it does not yet write `events`, update enrollments, or touch suppression. The current `/spike` console is temporary and is not app auth.
- shadcn/ui, TanStack Table, and Outfit via `next/font/google` are not installed or loaded.
- No **production** runtime evidence: the M0 checks passed locally, but this code is not deployed, and the day-8 token check has not run.

## Last stopping point

M0 code was written and verified only by local checks:

1. Next.js 16.4.6 App Router scaffold completed with Tailwind v4, ESLint, TypeScript, and Vitest.
2. Gmail adapter, crypto modules, Supabase helpers, spike schemas, and the `/spike` console implemented.
3. M0 migration applied to the linked Supabase project.
4. 124 tests added across 7 files; `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` pass locally.
5. Local smoke test: `/spike` returns 200 with the unlock form; `/api/mailboxes`, `/api/spike/check`, and a wrong unlock key return 401.
6. Documentation reorganized into `Core Documentation/`; README moved to the root; root `CLAUDE.md` shim added; Gmail deep dive written.
7. Alongside the local M0 work, automatic reply/bounce polling was added: a shared `checkMailbox` module, `POST /api/cron/poll` authenticated with `CRON_SECRET`, and a self-refreshing `/spike` page. The suite grew to 130 tests in 8 files.
8. Committed on `m0-gmail-connection-spike-2026-11-15-011025` and pushed to `origin`. Not merged. The localhost redirect URI was registered in Google Cloud; both OAuth and the M0 round trip (send, reply, bounce) were verified locally on 2026-11-15. No production deploy or day-8 check yet.

## Next actions (in order)

1. Review and merge the M0 branch via `/git-main`, then let Vercel deploy it to production.
2. On production, unlock `/spike` and connect both mailboxes once. That connect is authoritative and restarts the 8-day token window; do not reconnect either mailbox afterwards.
3. Repeat the M0 round trip on production (send, reply, bounce) and confirm the automatic poll records them. Confirm Supabase's `gatherer-poll` job points at the production URL every five minutes and check `cron.job_run_details` for 200s.
4. On day 8 or later after the production connect, run Test refresh token for both mailboxes and confirm `refresh_ok: true` with `age_days > 7`. Only then is M0 done.

## Blockers and risks

- **OAuth exercised locally only:** local consent, scopes, and the unverified-app warning worked. The production callback is registered but has not been exercised against this code.
- **Lehigh admin policy:** the Lehigh Workspace may block the OAuth app with `admin_policy_enforced`; the checklist says the address allows OAuth. Confirm both mailboxes are `active` on the production connect.
- **Redirect URI mismatch (resolved locally 2026-11-15):** the localhost URI is now registered and local consent succeeds. Local and production must each use their own origin, because the OAuth state cookie is host-scoped; the connect route refuses a mismatched origin in development with an actionable error.
- **Token key immutability:** `TOKEN_ENCRYPTION_KEY` must never change after the first mailbox connects. A change pauses both mailboxes and forces reconnection.
- **Shared database between local and production:** both environments use the same linked Supabase project, so a connect from either overwrites the same `mailboxes` row and resets `token_issued_at`. The production connect is the authoritative one for sign-off; do not repeat it before day 8, or the survival evidence is lost.
- **No deployed code:** production still serves the pre-M0 build, so no milestone can be signed off until the M0 code is committed, merged, and deployed.
- **Schema drift risk:** the applied schema is only reproducible if the migration files are committed. Avoid dashboard edits; use `supabase db diff -f` if any are made.
- **Table privileges before M1:** the initial migration grants `SELECT` to `authenticated` but does not revoke the write privileges Supabase default privileges may grant. Before M1 exposes authenticated sessions, verify with `has_table_privilege` and, if needed, revoke `INSERT/UPDATE/DELETE/TRUNCATE` on every app table from `anon` and `authenticated`. The current M0 surface has no browser database writes, so this is not an M0 blocker.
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
