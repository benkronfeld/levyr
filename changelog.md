# Changelog

> **Purpose:** Record a timeline of major additions and modifications to the project.
>
> **Scope:** Significant design, schema, infrastructure, and feature changes — not every commit. Each entry states what changed, why, and where to look. Day-level dates before the repository's first commit are derived from the spec and checklist, not from git.
>
> **Maintenance:** Append a new dated entry (newest first) for every notable change. Update existing entries only to correct facts. Routine refactors that change no behavior can be omitted.

## Format

```
## YYYY-MM-DD — Short title
- **Added/Changed/Removed/Fixed:** what changed
- **Why:** the reason, when not obvious
- **Where:** files, tables, endpoints, or spec sections
```

---

## 2026-11-14 — Local git and review tooling removed

- **Removed:** `.claude/agents/code-reviewer.md`, `.claude/commands/git-acp.md`, `.claude/commands/git-branch.md`, `.claude/commands/git-main.md`, `.claude/hooks/secret-blocker.js`, `.claude/hooks/auto-code-review.js`, `.githooks/pre-commit`, and `.githooks/pre-merge-commit`. `.claude/settings.json` is empty; `/change-docs` remains the only project command.
- **Why:** Ben removed the local review and git-command tooling; the repository keeps only the documentation workflow.
- **Where:** the paths above.

## 2026-11-14 — `/git-acp` restored for tiny changes directly on main

- **Changed:** `.claude/commands/git-acp.md` — restored as the tiny-change path: stages, commits, and pushes directly to `main`/`master` for a genuinely small change (roughly ≤10 files and ≤150 lines: docs, config, tooling, one-line fixes). It refuses a non-`main`/`master` branch, a clean tree, or a secret/build artifact, and a larger diff stops unless Ben explicitly approves. It fast-forwards from `origin/<base>` before committing and never force-pushes.
- **Why:** `/git-branch` + `/git-main` is the right ceremony for feature and milestone work but overkill for a one-line docs or config change. This restores the short path with explicit size and branch guardrails.
- **Where:** `.claude/commands/git-acp.md`, `CLAUDE.md` (Slash Commands), `changelog.md`, `project_status.md`.

## 2026-11-14 — Auto Code Review is a git pre-commit/pre-merge-commit gate

- **Changed:** The gate is now a git `pre-commit`/`pre-merge-commit` hook (`.githooks/pre-commit` and `.githooks/pre-merge-commit` → `.claude/hooks/auto-code-review.js --pre-commit`), enabled with `git config core.hooksPath .githooks`. Git supplies the exact staged index, so there is no shell command parsing: `cd`, wrappers, launchers, heredocs, `-a`, pathspecs, and every shell variant behave. An unreviewed commit is blocked with its fingerprint; Claude runs `code-reviewer` over `git diff --cached`, reports the findings to Ben, and — only with no Blocker or High — runs `--mark-reviewed <fingerprint>` before retrying.
- **Changed:** The fingerprint is the staged diff plus the sorted staged paths. `AUTO_REVIEW_SKIP=1 git commit ...` and `node .claude/hooks/auto-code-review.js --mark-reviewed --force` are explicit manual overrides; `git commit --no-verify` also bypasses the hook.
- **Changed:** `/git-branch` step 3 and `/git-acp` step 5 defer to the pre-commit gate and document the marker flow.
- **Why:** reviewing after every turn spent tokens when nothing was going to be committed, and parsing shell text to find commits produced an endless edge-case surface. The commit boundary is where a review protects the output, and Git already knows the exact content.
- **Where:** `.githooks/pre-commit`, `.githooks/pre-merge-commit`, `.claude/hooks/auto-code-review.js`, `.claude/commands/git-branch.md`, `.claude/commands/git-acp.md`, `CLAUDE.md` (Conventions), `project_status.md`.

## 2026-11-14 — `/git-acp` split into `/git-branch` and `/git-main`

- **Added:** `.claude/commands/git-branch.md` — creates or reuses a feature/milestone branch, then stages everything, writes a message from the diff, commits, and pushes to that branch. Milestone branches are named `<Mn>-<Heading-In-Title-Case>` from spec §1.6 (e.g. `M2-Leads-Companies`); other work uses `feature/`, `chore/`, or `fix/` prefixes. It never commits to or pushes `main`.
- **Added:** `.claude/commands/git-main.md` — the only path to `main`. It refuses a dirty tree or a branch with nothing ahead of `main`, runs `npm run lint`, `npm test`, and `npm run build` when those scripts exist, and audits every spec §1.6 checkbox for the branch's milestone as PASS / FAIL / UNVERIFIED with evidence. Any FAIL blocks the merge. On pass it fast-forwards `main`, merges with `--no-ff`, pushes, and deletes the local and remote branch.
- **Changed:** `/git-acp` was superseded by the two commands for feature work, then restored as the tiny-change path; it no longer pushes an arbitrary checked-out branch.
- **Changed:** Both commands were hardened after their first review. `main`, `master`, and `HEAD` are refused as branch names; detached `HEAD` and origin-only branches are handled explicitly; `/git-main` requires local and `origin/<branch>` to agree and refuses unaudited local `main` commits; Code Reviewer Blocker or High findings and `Needs fixes` verdicts block the merge; lint, test, and build are tracked separately; and the remote branch is deleted only after `merge-base --is-ancestor` confirms its tip is in `main`.
- **Why:** Committing straight to `main` made every save a release. Work now lands on a branch named for its milestone, and `main` only moves after an explicit audit of the branch against the spec.
- **Where:** `.claude/commands/git-branch.md`, `.claude/commands/git-main.md`, `CLAUDE.md` (Slash Commands, Subagents), `project_status.md`.

## 2026-11-14 — Code Reviewer subagent

- **Added:** `.claude/agents/code-reviewer.md` — a read-only subagent that reviews a finished chunk with fresh eyes against the project's principles (never double-send; never email someone who replied, bounced, or unsubscribed; opens are a soft signal; nothing enters Leads without a click; swappable finder) plus the architecture and security rules. Reports ranked findings with `file:line`, the principle violated, and a concrete failure scenario; never edits.
- **Added:** "Subagents" section in `CLAUDE.md`.
- **Why:** Review should test the code against the spec's actual invariants, not general code taste, and should run before a chunk is committed.
- **Where:** `.claude/agents/code-reviewer.md`, `CLAUDE.md`, `changelog.md`.

## 2026-11-14 — Secret Blocker hook

- **Added:** `.claude/hooks/secret-blocker.js`, a `PreToolUse` hook registered in `.claude/settings.json` for `Read|Edit|Write|MultiEdit|NotebookEdit|Grep|Bash|PowerShell`. It denies reading or editing credential files (`.env`, key/keystore files, `credentials.json`, cloud credential files), writing content matching high-confidence key patterns, shell commands that name a `.env` file or dump the environment, and git commits with a credential file staged. `.env.example` / `.env.sample` / `.env.template` and the hook's own source are allowlisted.
- **Why:** Gmail refresh tokens, the Supabase service key, and the AI provider keys live in `.env`; the hook keeps them out of transcripts and commits. The hook registration uses `onFailure: "block"`, so a broken hook fails closed.
- **Where:** `.claude/hooks/secret-blocker.js`, `.claude/settings.json`, `CLAUDE.md` (Conventions).

## 2026-11-14 — `/change-docs` slash command

- **Added:** `.claude/commands/change-docs.md` — after code changes, updates `CLAUDE.md`, `project_status.md`, and `changelog.md` from the actual diff and git history. Edits are minimal, and each file keeps its own scope: timeline, snapshot, standing instructions.
- **Added:** Row and usage note in `CLAUDE.md`'s Slash Commands section.
- **Why:** Keeps the three living documents accurate without re-deriving what changed each time. `CLAUDE.md` accuracy matters most because it loads into every future session.
- **Where:** `.claude/commands/change-docs.md`, `CLAUDE.md`, `changelog.md`.

## 2026-11-14 — GitHub repository renamed to lowercase `gatherer`

- **Changed:** The GitHub repository is `benkronfeld/gatherer` (lowercase). Every push previously printed a redirect warning from the old capitalized URL; the `origin` remote and the setup entry below now use the current link.
- **Why:** GitHub redirects the old `Gatherer` path, so pushes succeeded but logged noise. Pointing at the canonical URL removes the redirect and the chance of it breaking.
- **Where:** `.git/config` (`origin` remote), `changelog.md`.
- **Note:** `supabase/config.toml`'s `project_id = "Gatherer"` is the Supabase CLI's local project label, not a GitHub reference — left unchanged on purpose.

## 2026-11-14 — `/git-acp` slash command

- **Added:** Project slash command `.claude/commands/git-acp.md` — stages all changes, writes a commit message from the diff (or from an optional argument note), commits without skipping hooks, and pushes the current branch to GitHub. Refuses to stage secrets or build output.
- **Added:** "Slash Commands" section in `CLAUDE.md` documenting the command and how to invoke it.
- **Why:** One repeatable save-and-push step instead of ad-hoc git sequences.
- **Where:** `.claude/commands/git-acp.md`, `CLAUDE.md`.

## 2026-11-14 — Documentation baseline and initial schema

- **Added:** Initial Supabase migration `20261114052317_initial_schema.sql` — all enums, tables, partial indexes, RLS on every app table, `app_owner` + `is_owner()`, SELECT-only grants for `authenticated`, and the seeded `settings` row. Source: spec §2.3, §2.5.
- **Added:** Caveman logo at `public/Gatherer Caveman Logo (1).png`.
- **Added:** `CLAUDE.md`, `architecture.md`, `changelog.md`, `project_status.md`, `reference_docs.md`.
- **Changed:** `gatherer-setup-checklist.md` marked sections A–G and verification items DONE.
- **Why:** Complete the one-time infrastructure setup and establish the documentation set before feature work.
- **Where:** `supabase/migrations/`, `public/`, repo root.
- **Open:** The migration, `public/`, and the documentation files were untracked at the time of writing.

## 2026-11-12 — Repository, Supabase, and Vercel setup

- **Added:** Supabase CLI configuration (`supabase/config.toml`, project_id `Gatherer`), `.env.example` with variable names only, `.gitignore` covering `.env`, Next.js output, Vercel, and Supabase local state.
- **Added:** Initial deploy pipeline — GitHub `benkronfeld/gatherer` → Vercel, production branch `main`; commit `5c9fd89` ("Vercel Production").
- **Changed:** Checklist records Next.js/TypeScript/Tailwind/shadcn scaffolding as complete (§G) and all accounts/keys provisioned (§A–F). The scaffold itself is **not present in the repository** as of 2026-11-14.
- **Why:** Establish hosting, database, auth, Google OAuth, and API accounts before M0.
- **Where:** `package.json` (Supabase CLI dev dependency), `supabase/config.toml`, `.env.example`, `.gitignore`.

## 2026-11-05 — Project spec baseline

- **Added:** `gatherer-project-spec.md` — MVP PRD (goals, non-goals, UX, M0–M8 milestones) and engineering design (stack, architecture, schema, API, security, AI pipeline, scheduler jobs, risks).
- **Why:** Single source of truth for product and engineering decisions before building.
- **Where:** `gatherer-project-spec.md`.
