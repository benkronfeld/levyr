---
description: Stage, commit, and push a very small change directly to main
argument-hint: [commit subject, or a short note about what changed]
allowed-tools: Read, Grep, Glob, Agent, Bash(node .claude/hooks/auto-code-review.js:*), Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git show:*), Bash(git add:*), Bash(git commit:*), Bash(git push:*), Bash(git branch:*), Bash(git rev-parse:*), Bash(git fetch:*), Bash(git merge:*), Bash(git remote:*), Bash(git ls-files:*), Bash(wc:*)
---

# git acp — add, commit, and push a tiny change to main

Use this only for a small, low-risk change: docs, config, tooling, or a one-line fix. Anything larger, or anything that changes app behavior, goes through `/git-branch` and `/git-main`.

**This command writes `main` directly.** Never force-push, never `--amend`, never `--no-verify`.

User's argument (may be empty): $ARGUMENTS

Work from the repository root. Run the steps in order and stop at the first failure — do not improvise around a failed step.

## 1. Verify branch and size

```bash
git rev-parse --abbrev-ref HEAD
git status --short -uall
git diff --stat
git diff --cached --stat
git ls-files --others --exclude-standard
```

- If the branch is not `main` or `master`, stop. Use `/git-branch` instead. Call the detected branch `<base>` in the steps below.
- If the tree is clean, say so and stop. Never create an empty commit.
- Count every path in `git status --short -uall` — untracked files appear there, and `git diff --stat` alone misses them. Count changed lines from the two `--stat` outputs plus `wc -l` on the untracked files. If the change is more than ~10 files or ~150 lines, stop and recommend `/git-branch`. Only continue if Ben explicitly says this small-change path is fine.

## 2. Sync the base branch (fast-forward only)

```bash
git fetch origin
git merge --ff-only origin/<base>
```

If the fast-forward refuses (the local branch has diverged, or the merge would overwrite uncommitted work), stop and report. Never merge or rebase by hand here.

## 3. Guard

Never commit:

- secrets: `.env`, `.env.*` (`.env.example` is fine), `*.pem`, `*.key`, `credentials.json`, anything with a live token or password
- build or dependency output: `node_modules/`, `.next/`, `dist/`, `build/`, `supabase/.temp/`

If one would be staged, stop and show the file list. Do not add ignore rules unless asked.

## 4. Stage and commit

Run these as two separate tool calls: stage first, then commit, so a blocked or failed commit leaves the changes staged.

```bash
git add .
```

```bash
git commit -m "<subject>"
```

- Use the argument as the subject when it reads as one; otherwise write a single imperative subject of 72 characters or fewer from the actual diff.
- Add a body only when the diff needs explaining. Wrap at 72 columns.
- No attribution lines, no emoji, no "Generated with" footer.

## 5. Commit gate

The `git commit` is guarded by the Auto Code Review git pre-commit hook. If it blocks, Git prints the fingerprint and file list; review `git diff --cached`.

1. Run `code-reviewer` over the staged diff (`git diff --cached`) and report its findings to Ben most severe first.
2. If there is any Blocker or High finding, stop and ask Ben. Do not mark or retry until he answers.
3. Otherwise run `node .claude/hooks/auto-code-review.js --mark-reviewed <fingerprint>` with the fingerprint from the denial, then retry the commit.

Do not edit, stage, or unstage anything in response to the findings.

## 6. Push

```bash
git push origin <base>
```

If the push is rejected because `origin/<base>` moved, stop and report. Never force-push.

## 7. Report

One or two lines: the commit hash and subject, and how many files changed. Say that `main` was pushed.
