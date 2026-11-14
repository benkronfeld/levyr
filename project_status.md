# Project Status

> **Purpose:** Track milestones achieved, current progress, and the last stopping point so any session can resume without re-deriving state.
>
> **Scope:** Milestone status, what exists versus what is only specified, blockers, and the concrete next actions. Design detail lives in `architecture.md`; change history lives in `changelog.md`.
>
> **Maintenance:** Update the snapshot date and the affected sections at the end of any work session, and whenever a milestone or checklist item changes. "Done" means verified on the deployed Vercel app (spec §1.6), not locally.

**Snapshot:** 2026-11-14
**Phase:** Pre-build — setup complete, M0 not started
**Branch:** `main` (clean except uncommitted `.claude/` tooling and the doc updates that describe it)

## Milestones

| Milestone | Scope | Status |
|---|---|---|
| Setup | Accounts, secrets, Supabase, Google Cloud, Vercel, scheduler | **Complete** (checklist A–G marked DONE; exit criteria in section I not yet ticked) |
| M0 | Gmail connection spike — OAuth both mailboxes, send, reply detection, bounce, token survival | **Not started** |
| M1 | Auth, layout, nav, Outfit theme | **Not started** |
| M2 | Leads and Companies | **Not started** |
| M3 | Templates | **Not started** |
| M4 | Scheduler and sending engine + Settings | **Not started** |
| M5 | Sequences UI | **Not started** |
| M6 | Inbox and Engagement | **Not started** |
| M7 | Finder | **Not started** |
| M8 | DeepSeek personalization | **Not started** |
| MVP complete | M0–M8 + one real sequence + a week of clean runtime + spend < $49/mo | **Not started** |

## What exists

- `gatherer-project-spec.md` — complete product and engineering design.
- `gatherer-setup-checklist.md` — infrastructure steps marked complete.
- Supabase project linked; `supabase/config.toml` committed.
- Initial schema migration written and, per the checklist, pushed to the linked project.
- `.env` populated locally; `.env.example` committed; both Vercel and Supabase Vault configured per checklist.
- Google OAuth client, Hunter, DeepSeek, and Tavily accounts/keys provisioned (checklist).
- Scheduler jobs created in Supabase (checklist F).
- Caveman logo in `public/`.
- Local Claude Code tooling in `.claude/`: `/git-acp`, `/git-branch`, `/git-main`, and `/change-docs` commands, the **Code Reviewer** subagent (`.claude/agents/code-reviewer.md`), the **Secret Blocker** `PreToolUse` hook (`.claude/hooks/secret-blocker.js`, wired in `.claude/settings.json`), and the **Auto Code Review** git `pre-commit`/`pre-merge-commit` gate (`.githooks/pre-commit` and `.githooks/pre-merge-commit` → `.claude/hooks/auto-code-review.js`; enabled with `git config core.hooksPath .githooks`).

## What does not exist yet

- **The Next.js application itself.** No `app/`, `pages/`, `src/`, middleware, route handlers, components, or TypeScript config is committed. `package.json` contains only the Supabase CLI dev dependency, and there are no npm scripts.
- No tests or linters configured.

## Last stopping point

Documentation, schema, and local tooling were finalized after the infrastructure setup:

1. Initial schema migration authored from spec §2.3 and applied to the linked Supabase project.
2. Logo added to `public/`; migration, logo, and docs committed in `163bf05`.
3. `CLAUDE.md` and the four core docs created.
4. Project slash commands `/git-acp` and `/change-docs` added under `.claude/commands/`.
5. Secret Blocker `PreToolUse` hook added under `.claude/hooks/` and wired in `.claude/settings.json`.
6. Code Reviewer subagent added under `.claude/agents/`.
7. No application code written; no milestone attempted.

## Next actions (in order)

1. Reconcile the checklist's claim that the Next.js scaffold is done with the repository reality; scaffold the app (TypeScript, Tailwind, shadcn/ui, TanStack Table, Outfit via `next/font/google`).
2. Re-run the section I exit criteria against the deployed app.
3. Start **M0: Gmail connection spike** (spec §1.6) — this must pass before feature work, especially the day-8 refresh-token check.

## Blockers and risks

- **No app to deploy:** Vercel currently serves whatever was in commit `5c9fd89`; milestone checks cannot be run until the scaffold is committed.
- **Schema drift risk:** the applied schema is only reproducible if the migration file is committed. Avoid dashboard edits; use `supabase db diff -f` if any are made.
- **Token key:** `TOKEN_ENCRYPTION_KEY` must never change after the first mailbox connects.
- **Hunter pricing:** API-only pricing for ~200 lookups/month is still unconfirmed (spec open item 1); the provider interface keeps this swappable.
- **Milestone definition:** each milestone is done only when verified on the deployed production app.

## Session log

| Date | Session summary |
|---|---|
| 2026-11-14 | Authored initial schema migration; added logo; created `CLAUDE.md`, `architecture.md`, `changelog.md`, `project_status.md`, `reference_docs.md`. Stopped before scaffolding the app. |
| 2026-11-14 | Added `/git-acp` and `/change-docs` commands; pointed `origin` at lowercase `benkronfeld/gatherer`; corrected stale untracked-file notes. Stopped before scaffolding the app. |
| 2026-11-14 | Added the Secret Blocker hook and the Code Reviewer subagent; documented both in `CLAUDE.md` and `changelog.md`. Stopped before scaffolding the app. |
| 2026-11-14 | Split `/git-acp` into `/git-branch` (create or reuse a milestone/feature branch, commit, push) and `/git-main` (audit the branch against spec §1.6, then merge to `main` and delete it). Stopped before scaffolding the app. |
