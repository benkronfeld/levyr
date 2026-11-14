---
description: Stage everything, commit with a generated message, and push to GitHub
argument-hint: [optional short note about what changed]
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git add:*), Bash(git commit:*), Bash(git push:*), Bash(git branch:*), Bash(git rev-parse:*), Bash(git remote:*)
---

# git acp — add, commit, push

Stage everything in this repository, commit it with a message describing the change, then push to GitHub.

User's note (may be empty): $ARGUMENTS

Work from the repository root. Follow the steps in order and stop at the first failure — do not improvise around a failed step.

## 1. Inspect

Run `git status --short` and `git diff`. If something is already staged, also run `git diff --cached`.

If there is nothing to commit, say so and stop. Never create an empty commit.

## 2. Guard

Before staging, check the list of files that would be added. Do not commit any of these:

- secrets: `.env`, `.env.*` (`.env.example` is fine), `*.pem`, `*.key`, `credentials.json`, anything with a live token or password in it
- build or dependency output: `node_modules/`, `.next/`, `dist/`, `build/`, `supabase/.temp/`

If one shows up, stop and show the user the file list. Do not add ignore rules unless asked.

## 3. Stage

```bash
git add .
```

## 4. Write the message

Base it on the actual diff — never on assumptions.

- If the user's note above is non-empty, use it as the commit message, cleaned up (imperative mood, no trailing period).
- Otherwise write a single imperative subject line, 72 characters or fewer: `Add sequence template editor`, not `added stuff`.
- Add a short body only when the diff needs explaining (why, not what). Wrap at 72 columns.
- If the diff is large or mixes several unrelated things, use a subject plus a few bullet points.
- No attribution lines, no emoji, no "Generated with" footer.

## 5. Commit

```bash
git commit -m "<subject>" [-m "<body>"]
```

Do not use `--no-verify`, `--amend`, or `--no-gpg-sign`. If a hook fails, show the error and stop.

## 6. Push

Push the current branch to GitHub:

```bash
git push
```

If the branch has no upstream yet, use `git push -u origin HEAD`. Never force-push, never push a different branch, never touch `main` when working on another branch.

## 7. Report

Reply in two or three lines: the commit hash and subject, how many files changed, and the branch and remote it was pushed to. If the push failed, say so plainly and give the error.
