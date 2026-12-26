---
description: Stage, commit, and push all current work to a branch named for the feature or change, suffixed with the local date and time
argument-hint: [optional: name of the change, e.g. milestone 0]
allowed-tools: Read, Grep, Glob, Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git rev-parse:*), Bash(git remote:*), Bash(git config:*), Bash(git symbolic-ref:*), Bash(git cat-file:*), Bash(git branch:*), Bash(git add:*), Bash(git commit:*), Bash(git switch:*), Bash(git checkout:*), Bash(git restore:*), Bash(git push:*)
---

# git branch — commit work to a named branch

Create (or reuse) a branch named for the change, commit everything, and push it to `origin`. Run the steps in order and **stop at the first failed check**; report what failed instead of working around it.

User's note (may be empty): $ARGUMENTS

## 1. Preconditions — verify before changing anything

| Check | Command | Required result |
|---|---|---|
| Git repository | `git rev-parse --is-inside-work-tree` | `true` |
| Remote exists | `git remote` | includes `origin` |
| Not detached | `git branch --show-current` | a branch name, not empty |
| Git identity | `git config user.name` and `git config user.email` | both non-empty |
| No operation in progress | `git status` | does not say merging, rebasing, cherry-picking, or reverting |

If the identity is missing, tell the user to set it; do not set it for them.

Find the default branch:

```bash
git symbolic-ref --short refs/remotes/origin/HEAD   # normally origin/main
```

Fall back to `main` if that fails, or to `master` if `main` does not exist. **Never commit to or push the default branch in this command.**

## 2. Name the change

First confirm there is something to record. If the working tree is clean **and** the current branch has no unpushed commits (`git log --oneline @{u}..HEAD` when an upstream exists), report "Nothing to commit" and stop.

Derive a short name for the work:

- If the user's note above names it, use that.
- Otherwise read `git status --short`, `git diff`, and the untracked files, and summarize the dominant change in 2–4 words. If there are no working-tree changes, use the unpushed commits (`git log --oneline @{u}..HEAD`).
- If the current branch already has commits ahead of the default branch (`git log --oneline <default>..HEAD`), name the work from the whole branch, not just the unstaged diff.
- If the work belongs to a spec milestone (M0–M17), include it, for example `milestone-0` or `milestone-0-gmail-spike`.
- If the change spans unrelated areas or you cannot name it confidently, ask the user for a short name with AskUserQuestion. Never fall back to a date-only name.

Normalize the name to a slug:

- lowercase, ASCII;
- spaces and underscores become hyphens;
- drop characters outside `[a-z0-9-]`;
- collapse repeated hyphens and trim leading and trailing hyphens;
- at most 40 characters.

Examples: `milestone-0`, `milestone-0-gmail-spike`, `sequence-wizard`, `fix-double-send`.

Append the local timestamp as `-YYYY-MM-DD-HHMMSS`:

- bash: `date +%Y-%m-%d-%H%M%S`
- PowerShell: `Get-Date -Format "yyyy-MM-dd-HHmmss"`

The branch name is `<slug>-<timestamp>`, for example `milestone-0-2026-11-15-143205`. The name says what the branch is for; the timestamp keeps branches unique and shows when the work started.

## 3. Choose or create the branch

- Current branch is the default branch → if it has unpushed commits (`git log --oneline @{u}..HEAD` is non-empty), stop and report them; do not quietly move them onto a new branch. Otherwise create the new branch below.
- Current branch is non-default and its name is `<slug>-<YYYY-MM-DD-HHMMSS>` (strip a trailing `-YYYY-MM-DD-HHMMSS` and compare the rest to `<slug>`) → reuse it and continue.
- Otherwise → ask the user with AskUserQuestion: continue on the current branch, or create `<slug>-<timestamp>` from current HEAD. Do not guess. Commits already on the current branch are included either way.

Create only when needed:

```bash
git switch -c <slug>-<YYYY-MM-DD-HHMMSS>
```

Use `git checkout -b <name>` if `git switch` is unavailable. If the name already exists, append `-2`, `-3`, and so on; never reuse a name for unrelated work.

## 4. Stage and guard

```bash
git add -A
git status --short
git diff --cached --stat
```

Review every staged path. Then run these guards and stop on the first failure:

1. **Credential files.** Refuse to commit `.env`, `.env.*` except `.env.example`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa*`, `id_ed25519*`, `credentials*.json`, `service-account*.json`, `supabase/.env`. Unstage the offending path with `git restore --staged <path>` (fallback: `git reset HEAD -- <path>`) without touching the file, and report it. Do not delete or rewrite the user's file.
2. **Secrets on added lines.** Inspect the `+` lines of `git diff --cached -U0` and stop if a real credential appears: private-key blocks, `sk-...`, `ghp_...`, `github_pat_...`, `xox[baprs]-...`, JWTs (`eyJ...`), or a non-placeholder value assigned to `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `TOKEN_ENCRYPTION_KEY`, `GENERECT_API_KEY`, `HUNTER_API_KEY`, `DEEPSEEK_API_KEY`, or `TAVILY_API_KEY`. Placeholders (`...`, `<...>`, `your-...-here`, empty) and `.env.example` are fine.
3. **Large files.** Check staged blob sizes with `git cat-file -s :<path>`; stop and ask before committing anything over 5 MB.

Do not ignore, delete, or rewrite files to get past a guard.

If nothing ended up staged but the branch has unpushed commits, skip the commit and go to step 6.

## 5. Commit

Write the message from the actual diff:
- Subject: imperative, 72 characters or fewer, no trailing period; match the repo's existing commit style. Prefer the same words used in the branch slug.
- Body (optional): short `-` bullets when the change spans several areas.
- Use the user's note above to guide the message when it is non-empty, but verify it against the diff and never claim a change that is not there.

```bash
git commit -m "<subject>" -m "<body>"
```

Omit the second `-m` when there is no body. If a hook or the commit fails, stop and report the output. Do not use `--no-verify` unless the user explicitly asks.

## 6. Push

```bash
git push -u origin <branch>
```

- Never `--force` or `--force-with-lease`.
- If rejected because the remote branch has commits the local branch lacks, stop and report; do not rebase or force. Ask the user how to proceed.
- If the push fails on auth or network, report the error and the exact command to retry. The local commit is safe.

## 7. Report

Report the branch name (new or reused), the commit hash and subject, the push result, and the number of files committed. Then stop. Do not merge, do not switch to the default branch, and do not delete anything.
