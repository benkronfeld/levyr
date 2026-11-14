---
description: Create or reuse a feature/milestone branch, then stage, commit, and push to it
argument-hint: [optional: a branch name (no spaces), or a short note about what changed]
allowed-tools: Read, Grep, Glob, Agent, Bash(node .claude/hooks/auto-code-review.js:*), Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git show:*), Bash(git add:*), Bash(git commit:*), Bash(AUTO_REVIEW_SKIP=1 git commit:*), Bash(git push:*), Bash(git branch:*), Bash(git switch:*), Bash(git checkout:*), Bash(git merge:*), Bash(git rev-parse:*), Bash(git fetch:*), Bash(git ls-remote:*), Bash(git remote:*)
---

# git branch — save work on a branch, never on main

Put the current work on a feature or milestone branch. **This command never commits to or pushes `main`.**

User's argument (may be empty): $ARGUMENTS

Work from the repository root. Run the steps in order and stop at the first failure — do not improvise around a failed step.

## 1. Inspect

```bash
git rev-parse --abbrev-ref HEAD     # current branch
git status --short
git diff
git diff --cached
git log -1 --format=%H -- changelog.md          # last docs sync
git log --oneline <that-commit>..HEAD           # work on main since then
```

If the tree is clean and there is nothing to commit, say so and stop. Never create an empty commit.

## 2. Pick the branch

Start from the current branch reported in step 1, after `git fetch origin`:

- **Already on a feature branch** (anything other than `main`, `master`, or `HEAD`, compared case-insensitively): keep it. Do not create or rename a branch mid-stream. Sync it first: if `origin/<branch>` exists and `git log --oneline HEAD..origin/<branch>` is non-empty, run `git merge --ff-only origin/<branch>`; if that refuses, stop. Then go to step 3.
- **On `main` or `master` (any case):** create the branch first, before staging anything, so the base branch is never written to. The uncommitted changes carry over.
- **Detached `HEAD`:** always create a new branch at the current commit; otherwise the work is reachable only from the reflog. If the derived name already exists, choose another name or stop — never switch to the existing branch.

### Naming

Base the name on the actual work: the uncommitted diff plus the commits on `main` since the last changelog commit. Never guess from the argument alone.

- **Never use `main`, `master`, or `HEAD`** in any letter case, whatever the argument says. Refuse and pick a real name.
- If the argument is a single token with no spaces, use it verbatim as the branch name.
- **Milestone work** (implements an M0–M8 item in `gatherer-project-spec.md` §1.6): `<Mn>-<Heading-In-Title-Case>`, words hyphenated. Examples: `M1-Auth-Layout-Nav-Theme`, `M2-Leads-Companies`, `M4-Scheduler-And-Sending-Engine`.
- **Feature work not tied to a milestone:** `feature/<kebab-case-slug>`, e.g. `feature/leads-import`.
- **Tooling, docs, or infrastructure:** `chore/<kebab-case-slug>`, e.g. `chore/git-branch-commands`.
- **Bug fix:** `fix/<kebab-case-slug>`.
- Keep it under ~50 characters, using only letters, digits, `-`, `_`, and `/`.

### Create or reuse

When creating from `main` or `master`, check both the local branch and `origin` before creating anything:

```bash
git branch --list <name>
git ls-remote --heads origin <name>
```

- **Local branch exists:** `git switch <name>`. If it is behind `origin/<name>` (`git log --oneline <name>..origin/<name>` is non-empty), run `git merge --ff-only origin/<name>` before continuing; if that refuses, stop.
- **Only `origin/<name>` exists:** `git switch --track origin/<name>`. Never create a second local branch from `main` that conflicts with it.
- **Neither exists:** `git switch -c <name>`.

On detached `HEAD`, always `git switch -c <name>` at the current commit. If the name exists locally or on `origin`, pick another name or stop — never switch to the existing branch, or the detached commit is left behind.

Then assert the result before staging:

```bash
git rev-parse --abbrev-ref HEAD
```

If it prints `main`, `master`, or `HEAD` in any case, stop. Do not stage, commit, or push. Report which branch was created or reused, and why that name.

## 3. Review gate

The `git commit` in step 7 is guarded by the Auto Code Review git pre-commit hook. Do not run the reviewer here — it would review the working tree, and the commit gate would then review the same content again.

When the commit is blocked, Git prints the fingerprint and file list; review `git diff --cached`.

1. Run `code-reviewer` over the staged diff (`git diff --cached`) and report its findings to Ben most severe first.
2. If there is any Blocker or High finding, stop and ask Ben. Do not mark or retry until he answers.
3. Otherwise run `node .claude/hooks/auto-code-review.js --mark-reviewed <fingerprint>` with the fingerprint from the denial, then retry the commit.

Do not edit, stage, or unstage anything in response to the findings. If Ben says the work was already reviewed in this session, use `AUTO_REVIEW_SKIP=1 git commit ...` for this commit.

## 4. Guard

Before staging, check the file list. Never commit:

- secrets: `.env`, `.env.*` (`.env.example` is fine), `*.pem`, `*.key`, `credentials.json`, anything with a live token or password
- build or dependency output: `node_modules/`, `.next/`, `dist/`, `build/`, `supabase/.temp/`

If one appears, stop and show the file list. Do not add ignore rules unless asked.

## 5. Stage

```bash
git add .
```

## 6. Write the message

Base it on the actual diff — never on assumptions.

- If the argument is a note (it contains spaces), use it as the subject, cleaned up (imperative mood, no trailing period).
- Otherwise write a single imperative subject line of 72 characters or fewer: `Add sequence template editor`.
- Add a short body only when the diff needs explaining (why, not what). Wrap at 72 columns.
- Large or mixed diffs: subject plus a few bullets.
- No attribution lines, no emoji, no "Generated with" footer.

## 7. Commit and push

```bash
git commit -m "<subject>" [-m "<body>"]
git push -u origin HEAD
```

- Do not use `--no-verify`, `--amend`, or `--no-gpg-sign`. If a hook fails with an error other than the Auto Code Review denial, show the error and stop; handle the denial as described in step 3.
- Never force-push. Never push to `main`. Never run `git push` without an explicit branch target while on `main`.

## 8. Report

Two or three lines: the branch name and whether it was created or reused, the commit hash and subject, and how many files changed. Then one line: `main` was not touched — run `/git-main` when the branch is ready to merge.
