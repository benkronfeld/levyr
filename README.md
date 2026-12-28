# Levyr

A private, single-user outreach platform for finding emails, organizing leads, sending sequenced follow-ups, and tracking what works — built to replace a ~$49/month Hunter.io subscription.

![Levyr logo](public/levyr-logo-vector-dark.png)

## Status: M1–M3 complete and production-verified — M4 verified on production for the non-send surface; M5 implemented and verified locally; M0 checks pending

The design, Supabase schema, one-time infrastructure setup, Next.js App Router scaffold, and the **M0 Gmail spike** are in place. M0 criteria 1–4 passed **locally** on 2026-11-15: both mailboxes completed OAuth, a test email arrived, a reply was detected with the correct thread ID, and a bounce was detected. The M0 branch was reviewed and merged to `main` (`4dba866`). M0 is **not done**: the production mailbox round trip and the day-8 refresh-token check have not run.

**M3** (Templates) is merged and **verified on the deployed Vercel app** on 2026-11-15: the Email template/Created list, the TipTap email composer (subject, rich HTML body, formatting, link/image insert, attribute insert) with no preview — attribute preview belongs to the sequence wizard — and the pure renderer and preview API. **M4** (scheduler, sending engine, Settings) is merged and **verified on the deployed Vercel app** on 2026-11-15 for everything that does not send email: the claim RPC and engine checks against the production database, the tick's 401 gate, the open pixel, and the Settings pages. **M5** (Sequences UI) is implemented on a feature branch and verified by authenticated local runs on 2026-11-16 — the all-sequences table (Name, Draft/Active/Finished Status, per-section Progression, Performance icons, Actions; no category), four-stage wizard (list-picker audience table, steps, preview, settings), launch/pause/resume, and a public opt-out page since removed — but is not yet merged or deployed; live Gmail send/reply/bounce verification and the first real 3-step sequence remain the M4/M5 sign-off. Only M0’s production mailbox round trip and day-8 token check otherwise remain. **M6** (Inbox and Engagement) is committed on its milestone branch on 2026-11-19: a two-pane Inbox with the live Gmail thread and rich HTML replies (with a plain-text alternative), plus a three-tab sequence detail (Overview with a step timeline, Performance, Engagement); not deployed or browser-verified yet. Local typecheck, 960 tests in 65 files, lint, and build pass. M7 is implemented locally but not deployed; M17 (reliability) has not started, and AI personalization is a later version, not part of MVP.

What exists today:

- Product and engineering spec, setup checklist, and living documentation under `Core Documentation/` (linked below).
- The full Postgres schema, RLS policies, and `is_owner()` helper in `supabase/migrations/`, plus the M0 migration (`mailboxes.token_issued_at`, temporary `spike_sends`), the M1 grant hardening, the M2 query indexes, the folder-color migrations, the M4 sending-engine and hardening migrations, and the M5 sequences migration (`paused_at`, audience snapshots, launch/step RPCs).
- A linked Supabase project with the migrations applied.
- A Next.js 16.4.6 App Router scaffold with TypeScript, Tailwind v4, ESLint, and Vitest.
- The M0 Gmail adapter (`lib/gmail/`), token encryption (`lib/crypto/`), spike helpers (`lib/spike/`), and temporary `/spike` console with its API routes.
- **M1 auth and shell (merged):** single-owner Supabase Auth with `proxy.ts`, `/login`, and `lib/auth/`; the authenticated route group; the left-nav/sub-nav app shell; and the original Inter and blue theme (since replaced by Instrument Sans on a dark theme).
- **M2 Leads and Companies (merged and production-verified):** list-scoped People (`/leads`) and Companies (`/leads/companies`) screens with folder/list management, lead and company CRUD, color-coded company tags, server-side search, and pagination; owner-gated APIs under `app/api/{folders,lists,leads,companies,tags}/**`; shadcn/ui primitives and TanStack Table v8.
- **M3 Templates (merged and production-verified):** Email template/Created list, dedicated create/edit pages at `/sequences/templates/{new,[id]}` with a TipTap email composer (optional subject, formatting, links, images, attribute insert with fallbacks), the pure renderer in `lib/templates/render.ts`, and owner-gated `/api/templates`, `/api/templates/:id`, and `/api/templates/preview`.
- **M4 Scheduler, sending engine, Settings (merged; verified on production for the non-send surface):** `claim_due_message()` RPC and migration, `/api/cron/tick` with reconciliation/retry, multipart HTML sends, the upgraded `/api/cron/poll`, the `/api/t/o/[token]` open pixel, and the owner-gated Settings pages for mailboxes and defaults (the suppression page was later removed).
- **M5 Sequences UI (implemented and verified locally; not deployed):** the `/sequences` table with live performance and derived state, the four-stage wizard at `/sequences/new` (a list-picker audience shown in the People table shape, template/custom steps, per-lead preview, settings), the sequence detail and draft-edit pages, atomic launch plus pause/resume through service-role RPCs.
- **Automatic reply/bounce polling:** `POST /api/cron/poll` runs every five minutes from Supabase, authenticated with `CRON_SECRET`; the console refreshes itself, so no manual click is needed.
- 610 unit tests in 48 files; lint, typecheck, tests, and build pass locally.
- Environment template and a populated local `.env` (git-ignored).
- The supplied logo in `public/`.

## What it does

1. **Find an email while adding a lead** — a full name plus a company domain or LinkedIn profile URL; [won.dev](https://won.dev) sits behind a swappable provider interface and returns the verified work email with the person's title, employer and location; name-and-domain lookups are cached in `found_emails`. Fields it does not state are filled from a grounded Tavily search.
2. **Organize leads** — folders, lists, companies, and tags.
3. **Send sequences** — follow-ups from Ben's own Gmail mailboxes that stop automatically on reply or bounce, capped at one intro and three follow-ups. There is no unsubscribe or suppression feature.
4. **Show what worked** — replies, soft open signals, and per-template/per-sequence performance.

The product targets two campaign types: networking and informational interviews (low volume, high personalization) and B2B outreach for side ventures (higher volume).

## Stack

| Layer | Technology |
|---|---|
| Web app | Next.js App Router, React 19, Tailwind v4, shadcn/ui, TanStack Table v8, TipTap |
| Data, auth, scheduling | Supabase Postgres + Auth + `pg_cron` + `pg_net` |
| Email | Gmail API (OAuth 2.0) |
| Email and company enrichment | won.dev (swappable provider) |
| AI | DeepSeek + Tavily |
| Hosting | Vercel |

Scheduling lives in Supabase because Vercel's free cron runs only once a day: `/api/cron/tick` every minute (M4) and `/api/cron/poll` every 5 minutes (M0, upgraded in M4), both authenticated with `CRON_SECRET`.

## Repository layout

```
.
├── .claude/                     Project commands (/change-docs, /git-branch, /git-main, /review-branch, /production-verification)
├── .env.example                 Environment variable names and purposes
├── app/                         Next.js App Router: public landing at /, (auth)/login, (app) Leads/Companies/Templates pages, /spike, API routes
├── components/                  Public landing sections, app shell, common table/search primitives, list/lead/company workspaces, template editor/preview, shadcn/ui
├── components.json              shadcn/ui configuration
├── lib/                         Env, auth, crypto, Gmail adapter, spike helpers, audience repositories, template renderer, API helpers, Supabase access
├── proxy.ts                     Next 16 Proxy: optimistic auth gate
├── public/                      Levyr logo assets
├── supabase/
│   ├── config.toml              Supabase CLI config
│   └── migrations/              Schema, RLS, is_owner(), M0 spike tables, M1 auth hardening, M2 indexes, folder colors, M4 sending engine
├── Core Documentation/
│   ├── CLAUDE.md                Instructions for Claude Code sessions
│   ├── architecture.md          System design and component interactions
│   ├── changelog.md             Timeline of notable changes
│   ├── docs/reference/          Feature deep dives
│   ├── Levyr-project-spec.md    Product and engineering source of truth
│   ├── Levyr-setup-checklist.md One-time infrastructure setup
│   ├── project_status.md        Milestones, progress, next actions
│   └── reference_docs.md        Index of feature deep dives
├── AGENTS.md                    Generated by next dev; do not hand-edit
├── CLAUDE.md                    Root shim pointing at Core Documentation/CLAUDE.md
├── README.md                    This file
├── eslint.config.mjs            ESLint configuration
├── next.config.ts               Next.js configuration (Tailwind v4 via Turbopack)
├── package.json                 Dependencies and npm scripts
├── tsconfig.json                TypeScript configuration
└── vitest.config.mts            Vitest configuration
```

## Documentation

| Document | Read it for |
|---|---|
| [Levyr-project-spec.md](Core%20Documentation/Levyr-project-spec.md) | Product requirements, schema, API, scheduling — the source of truth |
| [Levyr-setup-checklist.md](Core%20Documentation/Levyr-setup-checklist.md) | One-time infrastructure setup, step by step |
| [architecture.md](Core%20Documentation/architecture.md) | Runtime components, flows, persistence, security boundaries, failure recovery |
| [project_status.md](Core%20Documentation/project_status.md) | Milestones, current progress, and the last stopping point |
| [reference_docs.md](Core%20Documentation/reference_docs.md) | Index of feature-specific deep dives |
| [changelog.md](Core%20Documentation/changelog.md) | Timeline of notable changes |
| [CLAUDE.md](Core%20Documentation/CLAUDE.md) | Standing instructions for Claude Code sessions |

## Roadmap

| Milestone | Scope |
|---|---|
| Setup | Accounts, secrets, Supabase, Google Cloud, Vercel, scheduler — **complete** |
| M0 | Gmail connection spike: OAuth both mailboxes, send, reply and bounce detection — **verified locally; production repeat and day-8 check pending** |
| M1 | Auth, layout, nav, Inter theme — **complete; verified on production 2026-11-15** |
| M2 | Leads and companies — **complete; verified on production 2026-11-15** |
| M3 | Templates — **complete; verified on production 2026-11-15** |
| M4 | Scheduler and sending engine + Settings — **merged; non-send surface verified on production 2026-11-15; live Gmail verification deferred to M5** |
| M5 | Sequences UI — **implemented and verified locally 2026-11-16; not deployed; live 3-step send pending** |
| M6 | Inbox and engagement — **committed on its milestone branch 2026-11-19; not deployed; browser and production verification pending** |
| M7 | Lead enrichment and LinkedIn lead import |
| M8 | Branding, sign-in redesign, and 12-hour sessions — **built locally; not deployed or verified on production** |
| M9–M16 | Remaining Version 1 features and follow-ons (spec §1.6) — **planned** |
| M14 | Landing page: nav, hero, and footer, with a Demo link — **built; not deployed** |
| M17 | Reliability and failure-proofing: job heartbeats, Health page, error log, invariant checks, independent alerts, safe recovery, backup/restore rehearsal, fault-injection tests, runbook — **planned** |
| Demo | Public demo (M13): separate deployment, fictional data, simulated sending, capped AI credit per visitor — **built; not deployed** ([details](Core%20Documentation/docs/reference/demo-site.md)) |
| Later versions | AI personalization (DeepSeek), API usage page, Intelligence page, lead heat score, Queue page, Research page (V1); agentic AI text box on the dashboard (V2) — spec §1.7 |

A milestone is "done" only when verified on the deployed Vercel app. MVP success also requires one real sequence, a week of clean runtime, and spend under $49/month.

## Security model

- RLS on every app table; the `authenticated` role has **SELECT only**. All writes go through route handlers with the server-only service-role key; M2 audience handlers call `apiOwnerGate()` before any read or write.
- The single owner is identified by `is_owner()` against private `app_owner`, not a hard-coded ID.
- Gmail refresh tokens are encrypted at rest with AES-256-GCM and `TOKEN_ENCRYPTION_KEY`; the encrypted token never reaches the browser.
- M1 adds single-owner Supabase Auth (email + password, signups disabled) with an `OWNER_EMAIL` allowlist. `proxy.ts` is an optimistic gate; protected layouts and mutating handlers re-check the owner because service-role writes bypass RLS. The temporary M0 `/spike` console is gated by an HMAC cookie derived from `CRON_SECRET` and now also requires the owner session; it is removed after the day-8 sign-off.
- The OAuth callback is CSRF-protected by a short-lived state cookie.
- The cron endpoints require a constant-time check of `Authorization: Bearer $CRON_SECRET` (poll and tick).
- Open tracking is a soft signal; replies are the real metric.

## Working in this repository

- `/change-docs` — after a feature or at the end of a session, sync `CLAUDE.md`, `project_status.md`, and `changelog.md` with the code.
- `/git-branch` — stage, commit, and push all work to a branch named for the change, suffixed with the date and time.
- `/git-main` — review the newest `/git-branch` branch (or one you name) for bugs, unhandled errors, and secrets; merge to `main` and push only if the review passes. The branch is kept.
- `/review-branch` — read-only second opinion on a branch's diff against `main`; reports findings and changes nothing.
- `/production-verification` — verify the newest merged milestone that still needs it on the deployed app with Playwright, using only test fixtures and test addresses; cleans up after itself and records a passing run in the living docs through `/change-docs`.

This is a private, single-user project: no public signup, no teams, and no billing.
