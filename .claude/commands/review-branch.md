---
description: Review a branch's diff against main with the feature-dev:code-reviewer subagent and report findings, without merging or changing anything
argument-hint: [optional: branch to review]
allowed-tools: Agent, Read, Grep, Glob, Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git show:*), Bash(git rev-parse:*), Bash(git remote:*), Bash(git symbolic-ref:*), Bash(git fetch:*), Bash(git ls-files:*), Bash(git merge-base:*), Bash(git rev-list:*), Bash(git branch:*)
---

# review branch — a second opinion before `/git-main`

Review one branch's diff against the default branch and report findings. This command is read-only: it never stages, commits, merges, pushes, or edits code. `/git-main` no longer runs a reviewer; run this first when a second opinion is wanted.

User-named branch (may be empty): $ARGUMENTS

## Hard rules

- Never stage, commit, push, merge, rebase, reset, or switch branches.
- Never edit files. Findings and the verdict are the whole output.
- Review only what the branch changes; report pre-existing issues separately.
- Verify every finding against the code before reporting it; no speculation.
- If the reviewer subagent is unavailable or returns no usable report, say the review failed rather than approving the branch.

## 1. Preconditions

```bash
git rev-parse --is-inside-work-tree   # true
git remote                            # includes origin
git fetch origin
git symbolic-ref --short refs/remotes/origin/HEAD   # normally origin/main
```

Fall back to `main`. Use `<base>` for `origin/<default>` so the diff is against the current remote default branch.

## 2. Pick the branch

- If the user named a branch above, use it.
- Otherwise review the branch that is checked out when it is not the default branch.
- Otherwise take the newest unmerged candidate:

  ```bash
  git branch --no-merged <base> --sort=-committerdate --format='%(refname:short)'
  ```

  Use the first name ending in `-YYYY-MM-DD-HHMMSS` (regex `-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}$`).

If no branch qualifies, stop and report, naming the branches you saw. Validate:

```bash
git rev-parse --verify refs/heads/<branch>
git log --oneline <base>..<branch>    # empty → nothing to review; stop
```

State the selection in the report: `Reviewing: <branch> against <base>`.

## 3. Read the diff

```bash
git diff --stat <base>...<branch>
git diff <base>...<branch>
git log --oneline <base>..<branch>
git log -p <base>..<branch>    # catch secrets added and later removed
```

Read the full diff; for large branches read it per file and open each changed file in full for context. An unavailable or unreadable diff fails the review.

## 4. Blocking checklist

**Blocker or High when any of these is present:**

1. **Bugs** — wrong logic or conditions, off-by-one, null/undefined dereference, broken imports or types, incorrect state updates, race conditions, data loss.
2. **Unhandled errors** — unawaited promises, missing `await`, uncaught async errors, I/O without `try/catch`, unchecked `response.ok`/status, route handlers with no error path, swallowed errors, a missing `return` after an error response, unhandled rejections, a missing error boundary.
3. **Secrets** — any real credential in the branch history or diff: private keys, API keys, tokens, passwords, database URLs with passwords, `.env` contents, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `TOKEN_ENCRYPTION_KEY`. Confirm no real env file is tracked (`git ls-files | grep -E '(^|/)\.env'` — only `.env.example` may appear).
4. **Project invariants broken** (see `Core Documentation/CLAUDE.md`) — client-side writes instead of service-role route handlers, Gmail tokens not encrypted, hard-coded owner identity, schema changes outside a migration, or anything that could double-send or email a replied, bounced, or unsubscribed contact.
5. **Schema/API drift** — a migration the code needs that is not written, or code and migration disagreeing.

**Not blockers:** style, naming, comments, refactors, and pre-existing issues outside the branch diff. List them separately and briefly.

For each finding give `file:line`, the concrete failure scenario, and a severity (Blocker / High / Medium / Low). Mark anything you cannot confirm **Needs user decision** instead of asserting it.

## 5. Reviewer pass

Delegate to the **`feature-dev:code-reviewer`** subagent using the `Agent` tool:

- give it the base and branch names, the changed-file list, and the full diff (paste it, or tell it the files to read);
- give it the blocking checklist above and the project invariants in `Core Documentation/CLAUDE.md`;
- tell it that Bash may be unavailable, so it should read the files at the checked-out tip and say which files it could not diff;
- require `file:line`, the failure scenario, and severity, with no edits.

The subagent is a second opinion, not the decision-maker: verify every finding yourself before including it, and fold confirmed ones into the report with attribution.

## 6. Report

Start with the verdict:

- **No blockers and no High findings** — say so, list any Medium/Low notes, and state that the branch is ready for `/git-main` (which reruns its own review and the checks).
- **Blocking findings** — start with **"Blocking findings"**, list them most severe first with `file:line` and the failure scenario, and tell the user to fix them, run `/git-branch`, then rerun this command and `/git-main`.

Then stop. Do not edit code, and do not merge.
