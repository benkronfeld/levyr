# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Current state of the repo

This is an **early-build** repository. The design work is done, the Supabase project is linked and migrated, the Next.js 16.4.6 App Router scaffold exists, and **M0 (Gmail spike), M1 (auth/shell/theme), M2 (Leads and Companies), M3 (Templates), and M4 (scheduler, sending engine, Settings) are merged to `main`, and M5 (Sequences UI) is implemented in the working tree — not yet committed, deployed, or production-verified.** M0 merged at `4dba866`; M1 at `59f7e88`; the nav refinements at `e589349`; the mandatory-reviewer git workflow at `a2b6393`; M2 at `c5447e4`; M3 plus the Leads polish at `c24f819`; the M3 review fixes at `756c2e7`; M4 at `870fa32`. **M1, M2, and M3 are verified on the deployed Vercel app (2026-11-15) and complete; M4 is merged and verified on production for the non-send criteria, with live send/reply/bounce verification deferred to M5.** Only the M0 production mailbox round trip and the day-8 refresh-token check remain. **M9 (reliability, observability, and failure-proofing) is defined in spec §1.6 and [`docs/reference/reliability.md`](docs/reference/reliability.md) and planned between M8 and the demo site; it is not started.** The repository contents are:

- `Core Documentation/` — this file, `gatherer-project-spec.md` (the source of truth for product, schema, API, and scheduling — read the relevant section before changing behavior), `gatherer-setup-checklist.md`, `architecture.md`, `changelog.md`, `project_status.md`, and `reference_docs.md`. Feature deep dives live in `Core Documentation/docs/reference/`.
- `README.md` (repository root) — project overview, stack, layout, documentation index, roadmap, and security model.
- `app/` — root layout (Inter + globals), a root page that redirects to `/leads` (M1), the login route under `app/(auth)/login/`, the authenticated route group `app/(app)/`, the temporary M0 console at `app/spike/`, the M0 route handlers under `app/api/mailboxes/` and `app/api/spike/`, the automatic reply/bounce poll at `app/api/cron/poll/`, and the favicon assets `icon.png`/`apple-icon.png` (Next.js file conventions). M2 adds the list-scoped People page `app/(app)/leads/page.tsx`, the Companies page `app/(app)/leads/companies/page.tsx`, their `loading.tsx`/`error.tsx` boundaries, the audience handlers under `app/api/{folders,lists,leads,companies,tags}/**`, and the selection endpoints `app/api/{leads,companies}/bulk`. M3 replaces the `/sequences/templates` placeholder with the templates list plus dedicated create/edit pages (`app/(app)/sequences/templates/{page,new/page,[id]/page}.tsx`, with `loading.tsx`/`error.tsx` boundaries) and adds `app/api/templates/{route,[id]/route,preview/route}.ts`. M4 adds `app/api/cron/tick/route.ts`, `app/api/t/o/[token]/route.ts` (public pixel), `app/api/settings`, `app/api/mailboxes/[id]`, `app/api/suppression`, and the real Settings pages (`app/(app)/settings/{page,defaults/page,suppression/page}.tsx` with loading/error boundaries). M5 adds the all-sequences page (`app/(app)/sequences/page.tsx`), the wizard (`app/(app)/sequences/new/page.tsx`), the detail and draft-edit pages (`app/(app)/sequences/[id]/page.tsx`, `app/(app)/sequences/[id]/edit/page.tsx`, each with loading/error boundaries), the owner-gated sequence handlers under `app/api/sequences/**`, and the public opt-out page `app/u/[token]/page.tsx` with its Server Action.
- `proxy.ts` — the Next 16 Proxy (Node runtime): optimistic auth gate that redirects protected pages to `/login` and returns 401 for protected APIs.
- `lib/` — `env.ts` (lazy required env, now including `ownerEmail()` and `supabaseAnonKey()`); `auth/` (`owner.ts` allowlist, `redirect.ts` safe `next`, `schema.ts` Zod, `actions.ts` sign-in/out, `current-user.ts` `getOwner`/`requireOwner`); `crypto/` (`token-cipher.ts` AES-256-GCM envelope, `server-key.ts`, `spike-gate.ts` HMAC gate); `cron/` (constant-time bearer auth); `gmail/` (`oauth.ts`, `client.ts`, `mime.ts`, `history.ts`, `classify.ts`, `match.ts`, `errors.ts`, `types.ts`); `spike/` (`guard.ts`, `access.ts` access-token cache, `check-mailbox.ts` shared poll logic, `schema.ts` Zod); `supabase/` (`server.ts` per-request auth client, `cookie-options.ts` shared httpOnly cookie settings; `admin.ts` service-role client; `mailboxes.ts`, `spike-sends.ts`). M2 adds `api/` (`owner.ts` `apiOwnerGate` 401 gate; `responses.ts` `json`/`apiError`/`parseJson`/`fieldErrors`/`NO_STORE`), `lists/` (`tree.ts` grouping and selection, `search.ts` sanitized ILIKE filter builder, `schema.ts`, `types.ts`), `leads/` (`schema.ts`, `status.ts` derived sending status, `types.ts`), `companies/` (`schema.ts`, `tags.ts` normalize/diff, `types.ts`), `validation/url.ts`, `pagination.ts`, `utils.ts` (`cn`), and `supabase/` `folders.ts`, `lists.ts`, `leads.ts`, `companies.ts`, `tags.ts`, `pg-errors.ts`. M3 adds `templates/` (`types.ts`, `schema.ts`, `render.ts` the pure `{{attribute|fallback}}` renderer, `body.ts` HTML-body text/content helpers, `format.ts` the created-date formatter, `sample.ts` the built-in sample used by the preview endpoint, `open-rate.ts` the pure aggregator) and `supabase/templates.ts` (template CRUD and batched open-rate hydration). Leads polish adds `contacts/avatar.ts` (person/company initials and a stable FNV-1a tone). M4 adds `engine/` (`types.ts`, `retry.ts`, `time-window.ts`, `render.ts`, `preflight.ts`, `send.ts`, `reconcile.ts`, `after-send.ts`), `poll/` (`types.ts`, `match.ts`, `decide.ts`, `optout-text.ts`), `tracking/` (`pixel.ts`, `gif.ts`), `settings/` (`schema.ts`), and `supabase/` `messages.ts`, `enrollments.ts`, `settings.ts`, `suppression.ts`, `tracking.ts`, `poll.ts`. M5 adds `sequences/` (`types.ts`, `schema.ts`, `audience.ts` the pure bucket classifier, `steps.ts` the step editor, `metrics.ts` the performance aggregator, `state.ts` the derived Current state, `format.ts`), `supabase/sequences.ts` (list/detail CRUD, RPC wrappers, audience loaders and signals, enrollment counts), `supabase/optout.ts` (token resolution and the idempotent unsubscribe write), `settings/timezones.ts` (the shared common-zone list), and the opt-out footer in `engine/render.ts`.
- `components/app-shell/` — left nav, sub-nav (with the page sidebar slot and a sliding People/Companies segmented control), app shell, icons, logo, and nav config (M1). M2 adds `components/ui/` (hand-copied shadcn/ui primitives), `components/common/` (TanStack Table v8 data table with optional row selection, the selection toolbar, pagination, search input, dialogs, empty/error/skeleton states, the click-to-edit `EditableCell`, `ContactAvatar`, and the client `CanonicalListUrl`), and the `lists/`, `leads/`, and `companies/` workspaces. The company Custom tags cell is an inline `CompanyTagsCell` popover (search or create, apply/remove immediately) — there is no separate tags dialog or toolbar action. M3 adds the `templates/` relaxed row list and the dedicated-page editor with a TipTap HTML email composer (subject, formatting, link/image insert, attribute insert). M4 adds `components/settings/` (mailboxes workspace, suppression workspace/add dialog, defaults form, status badge). M5 adds `components/sequences/` (all-sequences workspace and columns, detail page, performance summary, status badge, and the four-stage wizard under `wizard/`: audience, content, preview, settings, stage indicator, utility readers). `components.json` configures shadcn/ui (new-york style, neutral base); `lib/utils.ts` provides `cn`.
- `package.json` — Next.js 16.4.6, React 19, `@supabase/supabase-js`, `@supabase/ssr` 0.12.7, `server-only`, Zod 4; M2 adds `@tanstack/react-table` ^8.21.3, `radix-ui`, `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge`, and `tw-animate-css`. M3 adds `@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, and `@tiptap/extension-image` (StarterKit bundles link and underline) for the HTML email composer. Dev dependencies include Tailwind 4 through `@tailwindcss/turbopack`, ESLint, TypeScript, Vitest, and the Supabase CLI. It defines `dev`, `build`, `start`, `lint`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`), and `test:watch`. Run `npm install` first.
- `eslint.config.mjs`, `next.config.ts` (Tailwind v4 via Turbopack; `experimental.staleTimes` caches dynamic/static client-router entries for 30s), `tsconfig.json`, `vitest.config.mts` (Node environment, native tsconfig paths, `lib/**/*.test.ts`).
- `supabase/config.toml` — Supabase CLI config (project_id `Gatherer`).
- `supabase/migrations/20261114052317_initial_schema.sql` — the entire schema, RLS, and `is_owner()` helper. Committed.
- `supabase/migrations/20261115054837_m0_spike.sql` — **additive deviation from spec §2.3**: `mailboxes.token_issued_at` (token-age tracking for the day-8 check) and the temporary `spike_sends` table (owner-only RLS, SELECT grant to `authenticated`). Applied to the linked project. `spike_sends` is kept until the M0 day-8 sign-off, then folded into `messages` or dropped; `token_issued_at` is intended to stay.
- `supabase/migrations/20261115120000_m1_auth_hardening.sql` — revokes `INSERT`/`UPDATE`/`DELETE`/`TRUNCATE` from `anon` and `authenticated` on every public table, revokes `SELECT` from `anon`, and keeps `SELECT` for `authenticated`. Applied to the linked project on 2026-11-15; verified with `has_table_privilege` (authenticated SELECT only, no writes; anon no access).
- `supabase/migrations/20261115140000_m2_indexes.sql` — **additive only; no table, RLS, or grant changes**: indexes on `lead_list_members(list_id, lead_id)`, `company_list_members(list_id, company_id)`, `lists(folder_id)`, `company_tags(tag_id)`, a unique `tags(lower(name))`, and `leads`/`companies` `(created_at desc, id desc)` for stable pagination. Applied to the linked project on 2026-11-15.
- `supabase/migrations/20261115165000_folder_color.sql` — **additive only**: nullable `folders.color text` with `folders_color_check` over the 10 palette names. Null or an unknown value means automatic id-hash coloring. No table, RLS, or grant changes. Applied to the linked project on 2026-11-15.
- `supabase/migrations/20261115172000_folder_color_brown.sql` — replaces `folders_color_check` to add `'brown'`; no table, RLS, or grant changes. Automatic colors still hash over the original ten hues, so brown is opt-in. Applied to the linked project on 2026-11-15.
- `supabase/migrations/20261115190000_m4_sending_engine.sql` — **additive**: `messages.mailbox_id/to_email/rendered_body/rendered_body_text/claimed_at/reconcile_attempts`, a DB default for `tracking_token`, `events.source_message_id`, claim/index additions, unique `events(source_message_id)` and `suppression(email)`/`suppression(lower(domain))`, sequence/settings checks, and the `claim_due_message()` RPC (`SECURITY DEFINER`, `service_role` only). Applied to the linked project on 2026-11-15.
- `supabase/migrations/20261115200000_m4_engine_hardening.sql` — **additive follow-up**: `messages.after_send_pending` + its index and a unique `messages(enrollment_id, step_id)` for idempotent next-step creation. Applied to the linked project on 2026-11-15; the tick's `markMessageSent`/`createNextMessage` depend on it.
- `supabase/migrations/20261116090000_m5_sequences.sql` — **additive**: `sequences.paused_at`, `audience_list_ids`, and `audience_lead_ids`; metrics/audience indexes on `enrollments`, `messages`, and reply `events`; a replaced `claim_due_message()` with the paused-sequence predicate; and the service-role-only RPCs `replace_sequence_steps(uuid, jsonb)` and `launch_sequence(uuid, uuid[], timestamptz)`. Applied to the linked project on 2026-11-15.
- `AGENTS.md` — generated by `next dev`; do not hand-edit.
- `public/Gatherer Caveman Logo (1).png` — supplied logo. Committed.
- `.env.example` — variable names only. A populated `.env` exists locally and is git-ignored.

M0 is **in progress**, not done: both mailboxes completed OAuth locally, and test sends, a reply with the matching thread, and a bounce were observed locally on 2026-11-15. The production mailbox round trip and the day-8 refresh-token check remain. **Reply and bounce tracking is automatic**: Supabase calls `/api/cron/poll` every five minutes, and the `/spike` page refreshes itself; the "Check now" button is only for an immediate answer. The `/spike` console is temporary: it now requires both the M1 owner login and its existing `CRON_SECRET`-derived cookie, and is removed after the day-8 sign-off. M1 adds the login, shell/nav, and theme; M2 adds the Leads and Companies screens. The merged Leads polish adds the sliding People/Companies pill, click-to-edit table cells with contact avatars next to names, user-selectable rainbow folder colors including brown (stored in `folders.color`; the folder icon fills when collapsed and outlines when open), gray row and column separators, a compact `folder / list` header with search in the title row and list member counts in the sidebar, a quick folder expand/collapse animation, and faster tab switching (no server redirect; 30s client router cache). The same polish replaces the per-row 3-dot menus with a leading checkbox column and a selection bar above each table (count, inline actions, clear): Edit for one row, bulk Delete, and Add to list / Remove from list; company tags are edited inline in the Custom tags cell. **M3 adds the Templates list and the TipTap email composer; it is verified on production (2026-11-15) and complete.** **M4 adds the scheduler and sending engine (claim RPC, tick, poll application, open pixel) and the Settings surface (mailboxes, suppression, defaults); it is merged and verified on production for the non-send criteria (2026-11-15), with live Gmail verification deferred to M5.** **M5 adds the all-sequences table, the four-stage wizard (audience classification, template/custom steps, per-lead preview, settings with the opt-out toggle), atomic launch, pause/resume, the detail page, and the public `/u/<token>` opt-out page plus the unsubscribe footer; it is implemented in the working tree and verified by an authenticated local run, but is not committed, deployed, or production-verified.** M6–M9 work is not built (no inbox, engagement, finder, AI personalization, or reliability layer). See `project_status.md`.

The test suite is `npm test`: **593 tests in 45 files**, covering the token cipher, spike gate, cron bearer auth, OAuth URL/response handling, MIME building (text + multipart), history expiry, history-record slicing, classification, matching, the pure M1 auth modules, the M2 pure modules, the M3 template modules, the M4 pure modules (`engine/{retry,time-window,render}`, `poll/{match,decide,optout-text}`, `tracking/pixel`, `settings/schema`), and the M5 pure modules (`sequences/{audience,steps,metrics,state,format,schema}` plus the renderer's opt-out footer). `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` pass locally.

## Core Documentation

Four living documents track the project alongside this file. They are maintained by hand, not generated — update the relevant one in the same change that makes it stale.

| Document | Purpose and scope |
|---|---|
| [architecture.md](architecture.md) | System design and component interactions: runtime components, flows, persistence, security boundaries, deployment, failure recovery. |
| [changelog.md](changelog.md) | Timeline of major additions and modifications, newest first. Append an entry for every notable change. |
| [project_status.md](project_status.md) | Milestones achieved, current progress, and the last stopping point. Update the snapshot date and next actions at the end of a work session. |
| [reference_docs.md](reference_docs.md) | Index of feature-specific deep dives for complex logic (auth, sending, tracking, AI). Add a row when a `docs/reference/` document is created (under `Core Documentation/`). |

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

Target operating cost is well under $49/month, achieved by using APIs directly (Hunter, DeepSeek, Tavily) and owning the sending, tracking, and data. MVP success = all milestones M0–M9 verified on the deployed Vercel app, plus one real sequence sent, a week of runtime with no double-sends and no missed stop-on-reply, and tracked spend under $49/month. The final MVP step is a **separate public demo site** (spec §1.6, [`docs/reference/demo-site.md`](docs/reference/demo-site.md)): a shareable link for friends and recruiters with fictional fixtures, no production database or secrets, no sending, and no server-side storage of visitor input. It must never touch the production app or database. Explicit non-goals (spec §1.3, §1.7): multi-user/teams, billing, public signup, LinkedIn sequences, dashboard/home, linking companies to leads, an agentic AI companion, AI lead discovery, internship tracker.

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

The app is a standard Next.js project:

```bash
npm install
npm run dev
npm run build
npm run lint
npm run typecheck
npm test            # vitest run
```

`npm test` currently runs 593 tests in 45 files, including the M0 modules, the M1 auth modules, the M2 pure modules, the M3 template modules, the M4 engine/poll/pixel/settings modules, and the M5 sequence modules. The spec's remaining DB constraint test ("a lead cannot be in two active sequences") is covered by the M4 seeded engine check and by `launch_sequence()`'s conflict handling.

## Slash Commands

Project commands live in `.claude/commands/` and are invoked by typing the name after `/`. Slash command names cannot contain spaces.

| Command | File | What it does |
|---|---|---|
| `/change-docs` | `.claude/commands/change-docs.md` | `change docs` — after a feature or at the end of a session, brings `CLAUDE.md`, `project_status.md`, and `changelog.md` in line with the code. Facts come from the diff and git history only; edits are minimal, and each file keeps its own scope. |
| `/git-branch` | `.claude/commands/git-branch.md` | `git branch` — stages, guards against credential files and secrets, commits with a message from the diff, and pushes to `<change-slug>-<YYYY-MM-DD-HHMMSS>`, named from the work (for example `milestone-0-2026-11-15-143205`). Reuses a branch with the same slug, asks otherwise; never touches the default branch; never force-pushes. |
| `/git-main` | `.claude/commands/git-main.md` | `git main` — merges only the branch named by the user, otherwise the newest unmerged change branch (`<slug>-YYYY-MM-DD-HHMMSS`); reviews its diff for bugs, unhandled errors, and secrets, with a mandatory `feature-dev:code-reviewer` pass on the branch diff (an unavailable or unusable report fails the review), runs `lint`/`typecheck`/`test`/`build` when defined, then merges to `main` with `--no-ff`, runs the `/change-docs` workflow on `main` so the living docs reflect the merge, commits those three documents on `main`, and pushes. A blocking finding stops the merge. The branch is never deleted. |

Use `/change-docs` on its own at any time, e.g. `/change-docs added the sequence wizard`. It never commits. Use `/git-branch` to checkpoint work on a branch named for the change and `/git-main` to review it, merge it, and then update the living docs so they reflect the merge.

## Git: only Ben commits, pushes, or merges

**Absolute rule: Claude never runs `git commit`, `git push`, `git merge`, `git rebase`, `git pull`, `git revert`, `git cherry-pick`, `git reset`, `git checkout`, `git switch`, `git restore`, `git clean`, branch or tag creation/deletion/renaming, or `gh pr`/`gh release` mutations — unless Ben himself invokes `/git-branch` or `/git-main`.** Not at the end of a task, not to "checkpoint", not because a milestone is finished, not because the tree is clean, not because a previous session did it. Ben decides when history and the remote change. The one commit a command may create on the default branch is `/git-main`'s post-merge documentation commit, which exists so the living docs reflect the merge; nothing else may be committed there.

Read-only git is fine at any time: `status`, `diff`, `log`, `show`, `branch --list`, `branch --show-current`, `rev-parse`, `merge-base`, `rev-list`, `ls-files`, `fetch`, `tag --list`.

This is enforced mechanically, not only by this instruction.

**How it works:** one `PreToolUse` hook, `.claude/hooks/git-guard.mjs`, configured in `.claude/settings.local.json` (git-ignored, personal to Ben's machine). On every `Bash`/`PowerShell` call it inspects the command. If the command would change history or the remote — or is a `gh pr`/`gh release` mutation — it reads the latest user prompt from the session transcript Claude Code passes in (`transcript_path`). The command is allowed only when that latest prompt is `/git-branch` or `/git-main`. Claude Code records a slash command as a `<command-name>` line plus the expanded command body; the guard recognizes either form.

Background transcript entries are skipped structurally by the entry's `origin.kind`: subagent hand-backs and peer messages (`peer`) and background task notifications (`task-notification`), plus the matching text prefixes for older transcripts. A human-origin entry is never skipped, so a typed prompt that merely begins with one of those prefixes still revokes approval.

There are no approval files, tokens, timers, or sessions to go stale. Ben's typed command *is* the approval, and it stops applying the moment his latest prompt is anything else.

**When a git command is blocked:** stop and tell Ben, naming the exact command you wanted to run and why. Do not retry it, reword it, hide it inside a script or another command, edit the hook, edit `.claude/settings.local.json`, delete the approval token, or otherwise route around the guard. A blocked git command is Ben's decision, not an obstacle to solve.

**Adding or editing a command:** after creating or renaming a file in `.claude/commands/`, run `/reload-skills` in the session to re-scan command directories — no restart needed. If it still doesn't appear, the session was started from a different working directory, or with `--bare` / `--safe-mode`. Commands are only recognized at the start of a message, so `/change-docs` must lead the message, not follow other text.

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

Vercel hosts only the app; **Supabase owns scheduling** because Vercel's free cron runs once a day. Two jobs: `/api/cron/tick` every minute (implemented in M4) and `/api/cron/poll` every 5 minutes (implemented in M0, upgraded in M4).

**Current runtime surface:** the M1 login (`/login`), the authenticated route group behind `requireOwner()` with M2's working People (`/leads`) and Companies (`/leads/companies`) screens, M3's Templates list and editor (`/sequences/templates`, `/sequences/templates/new`, `/sequences/templates/[id]`), M4's working Settings pages (`/settings`, `/settings/suppression`, `/settings/defaults`), M5's all-sequences table (`/sequences`), wizard (`/sequences/new`), detail (`/sequences/[id]`), and draft editor (`/sequences/[id]/edit`), the M1 placeholder routes (`/sequences/inbox`, `/sequences/engagement`, `/finder`), the public opt-out page (`/u/[token]`), and the app shell/nav. M2 API handlers live under `/api/folders`, `/api/lists`, `/api/lists/:id/members`, `/api/leads`, `/api/leads/bulk`, `/api/companies`, `/api/companies/bulk`, `/api/companies/:id/tags`, and `/api/tags`; M3 adds `/api/templates` (GET/POST), `/api/templates/:id` (PATCH/DELETE), and `/api/templates/preview` (POST, stateless); M4 adds `/api/cron/tick` (cron secret), `/api/settings`, `/api/mailboxes/:id`, `/api/suppression`, and the public `/api/t/o/[token]` pixel; M5 adds `/api/sequences` (GET/POST), `/api/sequences/audience` (POST), `/api/sequences/:id` (GET/PATCH/DELETE), `/api/sequences/:id/steps` (PUT), `/api/sequences/:id/launch|pause|resume|preview` (POST). Owner-gated methods return `json`/`apiError` with `no-store`, mapping Postgres failures through `DataError`/`statusForDataError`. Root `proxy.ts` is the optimistic gate: protected pages redirect to `/login?next=<path>` and protected APIs return a JSON 401; `/login`, `/api/cron/*`, `/api/t/o/*`, `/u/*`, `/api/mailboxes/callback`, and static assets are public. The temporary `/spike` console and its routes (`/api/mailboxes`, `/api/mailboxes/connect`, `/api/mailboxes/callback`, `/api/spike/unlock`, `/api/spike/send`, `/api/spike/check`, `/api/spike/token-status`) remain until the day-8 sign-off; `GET /api/mailboxes` and the connect route are now owner-gated (no spike cookie), and the OAuth callback lands on `/settings`. The spike routes require the owner session **and** the HMAC `gatherer_spike` cookie derived from `CRON_SECRET`; the OAuth callback uses the `gatherer_oauth_state` cookie for CSRF; `/api/cron/poll` and `/api/cron/tick` require `Authorization: Bearer $CRON_SECRET`. The deep dives are [`docs/reference/auth.md`](docs/reference/auth.md), [`docs/reference/gmail-oauth.md`](docs/reference/gmail-oauth.md), and [`docs/reference/sending-engine.md`](docs/reference/sending-engine.md).

### Sending engine (the core of the system)

- `messages` **is** the queue. Launching a sequence snapshots the audience into `enrollments` and creates `messages` rows; later list additions are not auto-enrolled.
- The tick runs the claiming query from spec §2.3: only due messages whose enrollment and sequence are active (and the sequence is not paused), whose mailbox is active and past `next_send_not_before`, inside the sequence's ISO weekday and time window, and under the mailbox's `daily_cap`.
- Claim with `FOR UPDATE SKIP LOCKED`, set status `sending`, and in the same transaction push `mailboxes.next_send_not_before = now() + random(min_gap_seconds..max_gap_seconds)`. This is what makes concurrent ticks safe and enforces the randomized 2–5 minute gap.
- Before every send, re-check live: Gmail thread for replies/bounces, `suppression` (email or domain), that the enrollment is still `active`, and that the sequence is still active and unpaused. A sequence paused between the claim and preflight releases the row without consuming an attempt (`requeued`).
- Failures: 429 retries at 60s then 300s (three attempts total); network/timeout, 408, and 5xx are ambiguous and reconciled by RFC 822 (never resent); sender-side 4xx fails the message, cancels remaining, and stops the enrollment **without** suppression (the DSN/reply poll is the bounce path); revoked token → mailbox `paused`, queue halts.
- Crash safety: rows stuck in `sending` >10 minutes are reconciled by searching Gmail Sent for the stored `rfc822_message_id` **before** any retry. Never send twice.
- After a successful send, create the next step's row at `sent_at + days_after_previous`, moved into the next valid weekday/window.

### Polling and tracking

`/api/cron/poll` walks each active mailbox with `history.list` from the stored `history_id`, processes whole history records up to the per-run message cap, and advances `history_id` to the last fully inspected record so a backlog continues on the next poll. It matches new messages to known `thread_id`s, ignores messages from our own mailboxes (including replies sent from Gatherer), classifies reply / bounce (mailer-daemon) / unsubscribe-by-keyword, writes `events`, and updates enrollments and suppression. A 404 on an expired history ID falls back to a paginated recent sweep; the cursor is advanced only after the sweep completes.

The open pixel (`/api/t/o/[token]`) is public and token-keyed, always returns a 1×1 GIF, records `events` with `probable_proxy` when the fetch looks proxied (Google image proxy, Apple Mail, a prefetch/preview purpose header, or within 15 seconds of send), and skips views carrying an owner session cookie. Opens are a soft signal; replies are the real metric. The `/u/[token]` opt-out page is public and token-keyed: it resolves only a **sent** message, never unsubscribes on a page load (mail scanners prefetch links), and its POST action adds suppression (reason `unsubscribe`), inserts one deduped `unsubscribe` event (`source_message_id = optout:<message id>`), stops the enrollment unless already `stopped`/`completed`, and cancels remaining steps. When a sequence has `include_optout` on, the send renderer appends an unsubscribe footer (HTML and plain text) linking to it, ahead of the tracking pixel; without `PIXEL_BASE_URL` neither the footer nor the pixel is added.

### Reliability and observability (M9, planned)

Defined in spec §1.6 M9 and [`docs/reference/reliability.md`](docs/reference/reliability.md); not built. Planned: `cron_runs` heartbeats written at the start and finish of every tick and poll run, with an app-shell banner when the tick is silent for 5 minutes or the poll for 15; a Settings **Health** page showing job, queue, error, invariant, mailbox, and backup state with links to the affected records; a deduplicated `app_errors` log that never contains secrets or email content; periodic safety-invariant checks (suppressed recipients, active enrollments for replied/bounced leads, duplicate sends, overdue and stalled rows); deduplicated alerts through a channel independent of the failing component; audit-logged recovery actions that reconcile before requeueing and can never resend; a rehearsed backup restore; fault-injection tests; and the reliability runbook. It sits after M8 and before the demo site, and its clean production week is the evidence for the MVP soak.

### Security model

- RLS on every app table. `authenticated` gets **SELECT only**; all writes go through route handlers using `SUPABASE_SERVICE_ROLE_KEY`. Do not add client-side writes. The M1 hardening migration (`20261115120000_m1_auth_hardening.sql`) revokes write privileges from `anon`/`authenticated` and must be applied before authenticated sessions are exposed.
- Owner identity is not hard-coded: the single `auth.users` row is copied into private `app_owner`, and policies call `is_owner()`. Policies exist on every table.
- Gmail refresh tokens are encrypted AES-256-GCM (envelope `v1:<iv>:<tag>:<ciphertext>`, AAD `gatherer:refresh-token:v1`) with `TOKEN_ENCRYPTION_KEY`. **Never rotate that key** after tokens are stored; doing so forces both mailboxes to reconnect.
- The refresh token never reaches the browser: `/api/mailboxes` serializes an explicit public shape.
- M1 auth is Supabase Auth (email + password, signups disabled) with a single `OWNER_EMAIL` allowlist; a valid non-owner account is signed out and rejected. `proxy.ts` is an optimistic gate only — `app/(app)/layout.tsx` and every mutating handler call `requireOwner()` because service-role writes bypass RLS.
- M2 API handlers, including the `/api/{leads,companies}/bulk` selection endpoints, are owner-gated on every method with `apiOwnerGate()` before any read or write; they use the service-role client and map Postgres failures through `DataError`/`statusForDataError`. M2 changes no table, RLS policy, or grant.
- The M0 `/spike` gate is an HMAC cookie derived from `CRON_SECRET` (12 hours) with a 5/minute in-process rate limit. It is temporary scaffolding, **not** app auth; in M1 the console also requires the owner session, and the whole surface is removed after the day-8 sign-off.
- The OAuth callback is exempt from the owner gate and is protected by the 10-minute `gatherer_oauth_state` cookie instead; `/api/cron/*` is likewise exempt and uses `Authorization: Bearer $CRON_SECRET`.
- Cron endpoints authenticate with a constant-time check of `Authorization: Bearer $CRON_SECRET` (poll and tick).
- M5 sequence handlers are owner-gated on every method. Launch and step replacement call service-role-only RPCs that lock the sequence and require `draft`; draft PATCH/DELETE repeat the status check and map `sequence_not_draft` to 409. The public `/u/[token]` page is exempt from the owner gate: the token is the credential, the page exposes only the recipient's own address, and it suppresses only on an explicit POST.

### Data model gotchas

- Lead "sending status" is derived from the latest enrollment (`lib/leads/status.ts`) — never stored on `leads`.
- A lead can be in many lists; `leads.email` is `citext` and globally unique.
- The Leads and Companies screens are strictly list-scoped: a page always renders a list (the requested one or the first in the tree), and there is no All/Unlisted view. A missing or stale `?list_id` is written into the address bar client-side with `history.replaceState` (no server redirect). Add lead requires at least one `list_ids` entry; Add company requires a `list_id` and adds the company to that list.
- Row selection is page-scoped: the leading checkbox column selects rows on the current page only, the selection resets when the list, search, or page changes, and the bar edits one row (Edit, plus Tags for a company) or applies Delete / Add to lists / Remove from lists to the whole selection through `POST /api/leads/bulk` or `POST /api/companies/bulk`. Those endpoints accept up to 100 unique ids; bulk lead delete reports `deleted`/`blocked`/`failed` because leads in an enrollment are refused.
- Deleting a list deletes only its membership rows (`lead_list_members` or `company_list_members`). Records that belonged only to that list stay in `leads`/`companies` but are unreachable from the list-scoped UI until added to another list; the delete dialog warns about this.
- `folders.color` is nullable; a valid palette name overrides the id-hash folder color, and null/unknown values fall back to it. `folders_color_check` lists exactly the palette names in `lib/lists/folder-color.ts`; automatic assignment hashes over the original ten hues, so brown is opt-in.
- `tags.name` is unique case-insensitively via `tags_name_lower_key` on `lower(name)`; `createOrGetTag` compares in JS and resolves a concurrent 23505 by reading the winner back.
- List pagination is fixed `created_at desc, id desc`; the M2 migration adds matching indexes so pages do not overlap under concurrent inserts.
- `one_active_enrollment_per_lead` is a partial unique index, not application logic.
- `sequence_steps` are editable only while the sequence is `draft`; after launch, reject edits. `replace_sequence_steps()` enforces this under a row lock and validates positions, templates, and the zero-day opener.
- A sequence's audience is a snapshot: `sequences.audience_list_ids` and `audience_lead_ids` remember the draft selection, and launch enrolls only the explicit lead ids it is given. Later list additions are never auto-enrolled.
- `sequences.paused_at` is a separate switch from `status`: the claim ignores a paused sequence, preflight requeues a claim that raced a pause, and `launch_sequence()` clears it on launch.
- Sequence performance: `scheduled` counts `status = 'scheduled'` messages; `sent` counts distinct sent messages; `open_rate = opened / sent` (any open event, proxies included); `reply_rate = replied_enrollments / sent_enrollments`, so a reply from another sequence cannot inflate it. Rates are `null` when the denominator is zero. Current state is derived (`lib/sequences/state.ts`), never stored.
- The opt-out page resolves the same `tracking_token` as the pixel but only for a **sent** message. Its `unsubscribe` event is deduped through `events(source_message_id)` with an `optout:<message id>` value, so reloading or repeating the POST cannot duplicate it. `include_optout` is per sequence; the footer is only added when `PIXEL_BASE_URL` is set.
- A template's open rate is `opened / sent` over distinct `messages` rows with `status = 'sent'` joined through `sequence_steps.template_id`, counting a message once when it has any `type = 'open'` event. `probable_proxy` opens count; steps with `subject_override`/`body_override` still attribute to the step's template. `rate` is `null` when nothing has been sent. The Templates list does not display it; sequences show their own open and reply rates.
- A template body is HTML authored in the TipTap composer (subject is a single line). The editor deliberately shows no preview: unresolved attributes are surfaced in the sequence wizard's preview stage. `templates.body` is sent verbatim, so any change to sanitization or rendering must also cover the send path.
- Deleting a template referenced by a `sequence_steps` row fails the FK and surfaces as `template_in_use` (409); map 23503 only for that path.
- `leads` has no website column and no link to `companies`, so `{{website}}` resolves only when a caller supplies it (the preview endpoint's built-in sample lead); real sends in M4/M5 have no website source unless a lead website column is added later.
- Template names are not unique and `templates.created_at` is nullable; the list sorts by `name, id`.
- `manual_replies` (Ben replying from the Inbox) is separate from sequence `messages`: no tracking pixel, no opt-out line, no daily-cap contribution, but it must send in the original Gmail thread with correct `threadId`, `In-Reply-To`, and `References` headers.
- `found_emails` is both staging and cache, unique on `(lower(full_name), lower(domain), provider)`. Store every Hunter result; display only `valid` / `accept_all`. The three-sentence bio is cached on the same row so repeats cost no Tavily/DeepSeek calls.
- `settings` is a single row constrained to `id = 1`; `default_daily_cap` applies to newly connected mailboxes, while each mailbox's `daily_cap` is the per-mailbox limit.
- `spike_sends` is a **temporary M0 table**, not part of spec §2.3; it is kept until the M0 day-8 sign-off and then folded into `messages` or dropped. `mailboxes.token_issued_at` is a likewise additive M0 column for the day-8 refresh check, and reconnecting a mailbox refreshes it.
- `claim_due_message()` is the only atomic claim: it locks `messages` **and** `mailboxes` (`FOR UPDATE OF m, mb SKIP LOCKED`), marks the row `sending`, generates the RFC 822 id, and moves `mailboxes.next_send_not_before` forward. Never claim with a plain PostgREST select/update.
- The daily cap is counted in the global `settings.timezone`; the send window and weekday use the sequence's `timezone`. The window is end-exclusive and restricted to ISO weekdays 1–5.
- `messages` now carries `mailbox_id`, `to_email`, and rendered subject/body/plain-text snapshots. `tracking_token` defaults to a DB-generated hex token. `events.source_message_id` is unique when present, so poll writers must insert with conflict handling.
- The next step is scheduled with **that step's** `days_after_previous`, not the just-sent step's. Next-step creation is an idempotent upsert on `(enrollment_id, step_id)`; `messages.after_send_pending` marks a sent row whose scheduling has not finished and is resumed by the tick.
- Send error classification: network/timeout (no status), 408, and 5xx are ambiguous and reconciled by RFC 822 — never resent; 429 is retryable; 401 and permission 403 pause the mailbox; a 403 rate limit retries; other 4xx failures stop the enrollment without bounce or suppression (the DSN/reply poll supplies bounces and suppression).
- Suppression rows are unique by email and by lowercased domain; a send is blocked by either. The opt-out page adds the recipient's email with reason `unsubscribe`; reply-text “stop”/“unsubscribe” remains the other unsubscribe path.

### AI pipeline

Tavily search → DeepSeek draft (model from `DEEPSEEK_MODEL`, confirmed `DeepSeek-V4.1-Flash-1017`) → humanize pass → return draft plus source URLs. Never invent facts, never auto-send, and fall back to the plain template when search returns nothing. The Finder bio uses the same plumbing with its own three-sentence prompt.

## Design Style Guides

The UI is deliberately minimal (spec §1.4, §1.5, §2.1). Match these when building any screen:

- **Palette:** white background, black text, accent blue `#229DC8`. No other colors unless a status genuinely needs one; folder icons are the exception: a user-selected palette color from `folders.color`, or the deterministic id-hash fallback in `lib/lists/folder-color.ts`.
- **Typography:** Inter (Google Font) at weights 300/400/500/600/700, loaded with `next/font/google`. No other typefaces.
- **Brand:** the caveman logo sits at the top of the left nav. The nav is icon-only when collapsed and expands on hover or keyboard focus to icon + name; the "Gatherer" wordmark appears only when expanded. Sign-out lives on the Settings page.
- **Global layout:** left nav with three main tabs — **Leads, Sequences, Finder** — and a **Settings** gear pinned at the bottom. Sub-pages render in a second column between the nav and the page content (e.g. under Sequences: All sequences, Inbox, Engagement, Templates).
- **Browser tab:** every route sets its own `metadata.title` to the page name (People, Companies, Sequences, Templates, …); the root layout default is “Gatherer”. Add a title to any new page.
- **Login:** a single-account email + password screen. No signup screen and no account-switching affordances.
- **Interaction style:** simple tables, inline pop-up forms, live search filtering, and a top-right primary action per page (e.g. **Add template**, **Add lead**). Every primary button uses the Gatherer turquoise (`bg-brand`, `#229DC8`); the Button `default` variant is turquoise and `brand` is an alias, so no button renders as a black primary — create/add actions, Save, and non-destructive confirm actions included. Destructive buttons stay red. Page headers are a single row: the folder (or page name when unfiled) / list context, search, and the add action, with a gray bottom rule and a little space before the table. Keep chrome out of the way; there is no dashboard or home page in MVP.
- **Wizard pattern:** the New Sequence flow is four explicit stages (Audience → Email content → Preview → Settings) with blocked/warned leads surfaced inline and unresolved template attributes flagged in preview.
- **Editor pattern:** templates are written in a single email composer (subject, rich HTML body, formatting, link/image insert, attribute insert with an optional per-attribute fallback) with no live preview — the sequence wizard previews rendered emails and flags unresolved attributes. AI output is always shown for review and never sent unseen.
- **Copy tone:** plain and short. No promotional filler in the UI or in generated email drafts (the humanize pass strips AI-writing tells).

## Conventions

- Validate all inputs with shared Zod schemas on both forms and route handlers.
- M2 route handlers call `apiOwnerGate()` before any read/write, return via `json`/`apiError` with `no-store`, and translate Postgres failures into `DataError` codes with `statusForDataError` (routes may override `invalid_list`/`invalid_folder` to 400).
- Templates use `{{attribute|fallback}}` syntax with the six attributes in spec §1.5 (Templates: first name, last name, full name, company, job title, website). One pure renderer (`lib/templates/render.ts`) serves `/api/templates/preview` and the sequence preview/wizard; never duplicate or regex-scan the token syntax. Unknown attributes and missing values without a fallback render as empty text and are reported in `unresolved`, never emitted as raw tokens.
- Sequences: audience classification (`lib/sequences/audience.ts`), step editing (`steps.ts`), metrics (`metrics.ts`), and derived state (`state.ts`) are pure client-safe modules used by both the wizard and the routes. Suppressed leads are never enrolled; blocked (already active) leads are excluded; warned (emailed in the last 30 days) leads stay selectable. Launch and step replacement go through the RPCs, never ad-hoc multi-table writes, so the snapshot and the draft lock hold under concurrency. The wizard sends an explicit lead-id snapshot; it never re-derives the audience at launch.
- Sending: the tick claims through `claim_due_message()`, never auto-retries `sendMessage`, reconciles ambiguous outcomes by RFC 822 Message-ID, and checks suppression plus the latest thread for a reply immediately before sending. A row left `sending` is never resent; a 10-minute reconciler proves it first. Sends are HTML `multipart/alternative` built from `lib/engine/render.ts` (attribute values escaped, authored HTML untouched).
- Hunter stays behind a provider interface so the finder is swappable.
- Environment variables: names and purposes are in `.env.example` and spec §2.7. All must be set in Vercel production as well as `.env`.
- "Done" for each milestone (M0–M9) means verified on the deployed Vercel app, not just locally.
- Build order is spec §2.8; M0 (Gmail OAuth spike) comes before any feature work.
