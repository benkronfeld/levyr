# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state of the repo

This is a **pre-build** repository. The design work is done, the Supabase project is linked and migrated, and the Next.js application has **not been committed yet** (despite the checklist marking the scaffold as done). The repository contents are:

- `gatherer-project-spec.md` — the source of truth for product, schema, API, and scheduling. Read the relevant section before changing behavior.
- `gatherer-setup-checklist.md` — one-time infrastructure setup, marked DONE step by step.
- `supabase/config.toml` — Supabase CLI config (project_id `Gatherer`).
- `supabase/migrations/20261114052317_initial_schema.sql` — the entire schema, RLS, and `is_owner()` helper. Committed.
- `public/Gatherer Caveman Logo (1).png` — supplied logo. Committed.
- `.env.example` — variable names only. A populated `.env` exists locally and is git-ignored.

There are no build, lint, or test scripts yet. Do not assume `npm run dev` works until the app is scaffolded.

## Core Documentation

Four living documents track the project alongside this file. They are maintained by hand, not generated — update the relevant one in the same change that makes it stale.

| Document | Purpose and scope |
|---|---|
| [architecture.md](architecture.md) | System design and component interactions: runtime components, flows, persistence, security boundaries, deployment, failure recovery. |
| [changelog.md](changelog.md) | Timeline of major additions and modifications, newest first. Append an entry for every notable change. |
| [project_status.md](project_status.md) | Milestones achieved, current progress, and the last stopping point. Update the snapshot date and next actions at the end of a work session. |
| [reference_docs.md](reference_docs.md) | Index of feature-specific deep dives for complex logic (auth, sending, tracking, AI). Add a row when a `docs/reference/` document is created. |

The spec (`gatherer-project-spec.md`) remains the source of truth for requirements and design. These documents describe the system as built and how work is progressing.

## Project Goals

Replace a ~$49/month Hunter.io subscription with a **private, single-user** outreach platform (no teams, no billing, no public signup) that does four things:

1. **Find an email** (Hunter Email Finder, cached in `found_emails`, behind a swappable provider interface).
2. **Organize leads** into folders, lists, companies, and tags.
3. **Send sequenced follow-ups** that stop automatically when someone replies, bounces, or unsubscribes.
4. **Show what worked** through replies, opens (soft signal), and per-template/per-sequence performance.

It serves two campaign types from Ben's own mailboxes (personal Gmail, Lehigh Workspace):

- **Networking / informational interviews** — low volume, high personalization, no opt-out line.
- **B2B outreach for side ventures** — higher volume, opt-out line on.

Target operating cost is well under $49/month, achieved by using APIs directly (Hunter, DeepSeek, Tavily) and owning the sending, tracking, and data. MVP success = all milestones M0–M8 verified on the deployed Vercel app, plus one real sequence sent, a week of runtime with no double-sends and no missed stop-on-reply, and tracked spend under $49/month. Explicit non-goals (spec §1.3, §1.7): multi-user/teams, billing, public signup, LinkedIn sequences, dashboard/home, linking companies to leads, an agentic AI companion, AI lead discovery, internship tracker.

Core product invariants (spec §1.4):

1. Very simple UI.
2. Never double-send; never email someone who replied, bounced, or unsubscribed.
3. Opens are a soft signal only — replies are the real metric.
4. Nothing enters Leads without an explicit click.
5. The finder provider stays swappable.

## Commands

Supabase CLI is a dev dependency (`npx supabase`).

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase migration new <name>     # create a new migration
npx supabase db push                  # apply migrations to the linked project
npx supabase db diff -f <name>        # capture dashboard changes as a migration
npx supabase start                    # local stack: API :54321, DB :54322, Studio :54323, Mail :54324
npx supabase db reset                 # rebuild local DB from migrations + seed
```

Schema changes go through migration files only — never edit the production schema in the dashboard without capturing it with `db diff`. `supabase/.temp/` is git-ignored, `supabase/migrations/` is not.

Once the Next.js app exists, expect the conventional `npm run dev`, `npm run build`, `npm run lint`. Tests required by the spec: template renderer unit tests (M3) and the "lead cannot be in two active sequences" DB constraint test (M4).

## Slash Commands

Project commands live in `.claude/commands/` and are invoked by typing the name after `/`. Slash command names cannot contain spaces.

| Command | File | What it does |
|---|---|---|
| `/git-acp` | `.claude/commands/git-acp.md` | Stages everything, writes a commit message, commits, and pushes directly to `main` — only for a tiny change (roughly ≤10 files and ≤150 lines: docs, config, tooling, one-line fixes). Refuses a non-`main` branch, a clean tree, a larger diff, or if a secret or build artifact would be staged; fast-forwards before committing and never force-pushes. |
| `/git-branch` | `.claude/commands/git-branch.md` | Creates or reuses a branch for the current work, then stages everything (`git add .`), writes a commit message from the diff, commits, and pushes to that branch. Names milestone branches `<Mn>-<Spec-Heading>` (e.g. `M2-Leads-Companies`) and other work `feature/…`, `chore/…`, or `fix/…`. Never commits to or pushes `main`; refuses if a secret or build artifact would be staged. |
| `/git-main` | `.claude/commands/git-main.md` | Merges a branch to `main` only after auditing it: preconditions (clean tree, commits ahead), npm lint/test/build when those scripts exist, and a PASS/FAIL/UNVERIFIED row per spec §1.6 checkbox for the branch's milestone. Any FAIL blocks the merge. On pass, fast-forwards `main`, merges with `--no-ff`, pushes, and deletes the local and remote branch. |
| `/change-docs` | `.claude/commands/change-docs.md` | `change docs` — after a feature or at the end of a session, brings `CLAUDE.md`, `project_status.md`, and `changelog.md` in line with the code. Facts come from the diff and git history only; edits are minimal, and each file keeps its own scope. |

Use `/git-branch` when Ben asks to save and push work, e.g. `/git-branch fixed the nav collapse`. Use `/git-acp` for a genuinely tiny change that should go straight to `main`, e.g. `/git-acp fixed the nav label`; it skips the branch and the `/git-main` audit. Prefer both over ad-hoc `git add`/`commit`/`push` sequences. `main` moves only through `/git-main` after its audit, or `/git-acp` for a tiny change.

Use `/change-docs` after a meaningful feature lands or when a session wraps up, e.g. `/change-docs added the sequence wizard`. It never commits — run `/git-branch` afterwards.

`/git-main` is the normal path to `main`: for milestone and feature work, run it once the branch is verified on the deployed app; UNVERIFIED boxes it cannot check from the repo are reported and confirmed before merging. `/git-acp` is the only other path, and only for a tiny change. Never merge or push to `main` by hand.

**Adding or editing a command:** after creating or renaming a file in `.claude/commands/`, run `/reload-skills` in the session to re-scan command directories — no restart needed. If it still doesn't appear, the session was started from a different working directory, or with `--bare` / `--safe-mode`. Commands are only recognized at the start of a message, so `/git-branch` must lead the message, not follow other text.

## Subagents

Project subagents live in `.claude/agents/` and are invoked with the Agent tool by `subagent_type`.

| Agent | File | What it does |
|---|---|---|
| Code Reviewer | `.claude/agents/code-reviewer.md` | Reviews a finished chunk of code with fresh eyes against the product invariants and architecture rules above (never double-send, never email someone who replied/bounced/unsubscribed, nothing enters Leads without a click, RLS write boundary, swappable finder). Reports ranked findings with `file:line`, the principle violated, and a concrete failure scenario. Reports only — never edits. Run it after a feature or fix lands and before `/git-branch`. |

New agent files are picked up when a session starts; if `code-reviewer` is not offered, start a new session.

## Architecture Summary

Single-user, private lead-gen and cold-email platform. One login only; no signup, no multi-tenancy, no billing. Next.js App Router on Vercel for the UI and route handlers; Supabase Postgres for data, Auth, and scheduling; external APIs for Gmail, email finding, and AI.

### System layout

```
Browser (Next.js App Router)
   │ Supabase Auth session
   ▼
Vercel route handlers ──► Supabase Postgres (queue + data, RLS)
   │        ├─► Gmail API (send, history.list)
   │        ├─► Hunter (finder), DeepSeek + Tavily (AI)
   └─► Supabase (pg_cron + pg_net) calls /api/cron/* with CRON_SECRET

Recipient ──► GET /api/t/o/{token}.png (pixel)   ──► GET /u/{token} (opt-out)
```

Vercel hosts only the app; **Supabase owns scheduling** because Vercel's free cron runs once a day. Two jobs: `/api/cron/tick` every minute, `/api/cron/poll` every 5 minutes.

### Sending engine (the core of the system)

- `messages` **is** the queue. Launching a sequence snapshots the audience into `enrollments` and creates `messages` rows; later list additions are not auto-enrolled.
- The tick runs the claiming query from spec §2.3: only due messages whose enrollment and sequence are active, whose mailbox is active and past `next_send_not_before`, inside the sequence's ISO weekday and time window, and under the mailbox's `daily_cap`.
- Claim with `FOR UPDATE SKIP LOCKED`, set status `sending`, and in the same transaction push `mailboxes.next_send_not_before = now() + random(min_gap_seconds..max_gap_seconds)`. This is what makes concurrent ticks safe and enforces the randomized 2–5 minute gap.
- Before every send, re-check live: Gmail thread for replies/bounces, `suppression` (email or domain), and that the enrollment is still `active`.
- Failures: 429/5xx back off exponentially (max 3 attempts); permanent bad address → message `failed`, enrollment `bounced`; revoked token → mailbox `paused`, queue halts.
- Crash safety: rows stuck in `sending` >10 minutes are reconciled by searching Gmail Sent for the stored `rfc822_message_id` **before** any retry. Never send twice.
- After a successful send, create the next step's row at `sent_at + days_after_previous`, moved into the next valid weekday/window.

### Polling and tracking

`/api/cron/poll` walks each active mailbox with `history.list` from the stored `history_id`, matches new messages to known `thread_id`s, ignores messages from our own mailboxes (including replies sent from Gatherer), classifies reply / bounce (mailer-daemon) / unsubscribe-by-keyword, writes `events`, updates enrollments and suppression, then advances `history_id`. A 404 on an expired history ID falls back to a full sync of recent threads.

The open pixel is public and token-keyed, always returns a 1×1 GIF, records `events` with `probable_proxy` when the fetch looks proxied (Google image proxy, Apple Mail, or within seconds of send), and ignores Ben's own views. Opens are a soft signal; replies are the real metric.

### Security model

- RLS on every app table. `authenticated` gets **SELECT only**; all writes go through route handlers using `SUPABASE_SERVICE_ROLE_KEY`. Do not add client-side writes.
- Owner identity is not hard-coded: the single `auth.users` row is copied into private `app_owner`, and policies call `is_owner()`. Policies exist on every table.
- Gmail refresh tokens are encrypted AES-256-GCM with `TOKEN_ENCRYPTION_KEY`. **Never rotate that key** after tokens are stored; doing so forces both mailboxes to reconnect.
- Cron endpoints authenticate with a constant-time check of `Authorization: Bearer $CRON_SECRET`.

### Data model gotchas

- Lead "sending status" is derived from the latest enrollment — never stored on `leads`.
- A lead can be in many lists; `leads.email` is `citext` and globally unique.
- `one_active_enrollment_per_lead` is a partial unique index, not application logic.
- `sequence_steps` are editable only while the sequence is `draft`; after launch, reject edits.
- `manual_replies` (Ben replying from the Inbox) is separate from sequence `messages`: no tracking pixel, no opt-out line, no daily-cap contribution, but it must send in the original Gmail thread with correct `threadId`, `In-Reply-To`, and `References` headers.
- `found_emails` is both staging and cache, unique on `(lower(full_name), lower(domain), provider)`. Store every Hunter result; display only `valid` / `accept_all`. The three-sentence bio is cached on the same row so repeats cost no Tavily/DeepSeek calls.
- `settings` is a single row constrained to `id = 1`; `default_daily_cap` applies to newly connected mailboxes, while each mailbox's `daily_cap` is the per-mailbox limit.

### AI pipeline

Tavily search → DeepSeek draft (model from `DEEPSEEK_MODEL`, confirmed `DeepSeek-V4.1-Flash-1017`) → humanize pass → return draft plus source URLs. Never invent facts, never auto-send, and fall back to the plain template when search returns nothing. The Finder bio uses the same plumbing with its own three-sentence prompt.

## Design Style Guides

The UI is deliberately minimal (spec §1.4, §1.5, §2.1). Match these when building any screen:

- **Palette:** white background, black text, accent blue `#229DC8`. No other colors unless a status genuinely needs one.
- **Typography:** Outfit (Google Font) at weights 300/400/500, loaded with `next/font/google`. No other typefaces.
- **Brand:** the caveman logo sits at the top of the left nav. The nav is icon-only when collapsed and expands (on hover or expand) to icon + name; the "Gatherer" wordmark appears only when expanded.
- **Global layout:** left nav with three main tabs — **Leads, Sequences, Finder** — and a **Settings** gear pinned at the bottom. Sub-pages render in a second column between the nav and the page content (e.g. under Sequences: All sequences, Inbox, Engagement, Templates).
- **Login:** a single-account email + password screen. No signup screen and no account-switching affordances.
- **Interaction style:** simple tables, inline pop-up forms, live search filtering, and a top-right primary action per page (e.g. **Add template**, **Add lead**). Keep chrome out of the way; there is no dashboard or home page in MVP.
- **Wizard pattern:** the New Sequence flow is four explicit stages (Audience → Email content → Preview → Settings) with blocked/warned leads surfaced inline and unresolved template attributes flagged in preview.
- **Editor pattern:** template and AI-personalization editors show a live preview against a sample lead; AI output is always shown for review and never sent unseen.
- **Copy tone:** plain and short. No promotional filler in the UI or in generated email drafts (the humanize pass strips AI-writing tells).

## Conventions

- A **Secret Blocker** PreToolUse hook (`.claude/hooks/secret-blocker.js`, wired in `.claude/settings.json`) blocks reading, writing, or grepping `.env` and key files, writing content that looks like an API key, shell commands that name `.env`, and commits with a credential file staged. It fails closed. Do not try to work around it — if a task needs a value from `.env`, ask Ben.
- An **Auto Code Review** git `pre-commit`/`pre-merge-commit` hook (`.githooks/pre-commit` and `.githooks/pre-merge-commit` call `.claude/hooks/auto-code-review.js --pre-commit`; enabled once per clone with `git config core.hooksPath .githooks`) runs before every `git commit` and every `git merge --no-ff`. If the staged content has not been reviewed, it blocks the commit, prints its fingerprint, and directs Claude to run the `code-reviewer` subagent over `git diff --cached`, report the findings to Ben, and then either stop for Ben (Blocker/High) or run `node .claude/hooks/auto-code-review.js --mark-reviewed <fingerprint>` before retrying. Git supplies the exact index, so there is no shell parsing and `cd`, wrappers, heredocs, `-a`, and pathspec commits all behave. It does not run after ordinary turns. Manual override: `AUTO_REVIEW_SKIP=1 git commit ...` or `git commit --no-verify`.
- Validate all inputs with shared Zod schemas on both forms and route handlers.
- Templates use `{{attribute|fallback}}` syntax with the six attributes in spec §1.5 (Templates: first name, last name, full name, company, job title, website).
- Hunter stays behind a provider interface so the finder is swappable.
- Environment variables: names and purposes are in `.env.example` and spec §2.7. All must be set in Vercel production as well as `.env`.
- "Done" for each milestone (M0–M8) means verified on the deployed Vercel app, not just locally.
- Build order is spec §2.8; M0 (Gmail OAuth spike) comes before any feature work.
