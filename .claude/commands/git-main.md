---
description: Review the newest /git-branch branch (or a named branch) with the code-reviewer subagent, then merge it to main, update the living docs to reflect the merge, and push only if the review passes
argument-hint: [optional: branch to merge]
allowed-tools: Agent, Read, Grep, Glob, Edit, Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git show:*), Bash(git rev-parse:*), Bash(git remote:*), Bash(git symbolic-ref:*), Bash(git fetch:*), Bash(git ls-files:*), Bash(git merge-base:*), Bash(git rev-list:*), Bash(git branch:*), Bash(git switch:*), Bash(git checkout:*), Bash(git pull:*), Bash(git merge:*), Bash(git add:*), Bash(git commit:*), Bash(git push:*), Bash(npm run lint:*), Bash(npm run typecheck:*), Bash(npm test:*), Bash(npm run build:*)
---

# git main — review, then merge to main

This is the only path to the default branch. Select one branch, review it, and merge only on a clean review. Any blocking finding means **no merge**, and the branch is left untouched. After the merge, update the living docs so they reflect it, then commit them to the default branch before pushing.

User-named branch (may be empty): $ARGUMENTS

## Hard rules

- Never force-push, never `git reset --hard`, never discard uncommitted work.
- Never delete the branch — locally or on `origin`. It is the backup.
- Never merge with a dirty working tree, a failed check, or an unresolved finding.
- The only commit this command creates on the default branch is the post-merge documentation commit in step 7; it never commits anything else there.
- **Never run the change-docs step unless the review passed with no blocking findings, every check passed, and the merge succeeded.** If Ben needs to fix anything, nothing is merged and the docs are not touched.
- **Always run the `feature-dev:code-reviewer` subagent on the branch diff. If it cannot run, errors, or returns no usable report, the review fails and nothing is merged.**
- Stop and report on every failure; do not improvise around it.
- Use only an existing local branch, verified with `git rev-parse --verify refs/heads/<branch>`; never interpolate unvalidated text into a git command.

## 1. Preconditions

| Check | Command | Required result |
|---|---|---|
| Repository | `git rev-parse --is-inside-work-tree` | `true` |
| Remote exists | `git remote` | includes `origin` |
| Clean tree | `git status --porcelain` | empty |
| No operation in progress | `git status` | no merge, rebase, cherry-pick, or revert |
| Remote state | `git fetch origin` | succeeds |

If the tree is dirty, stop and list the files; do not commit, stash, or discard them.

Default branch: `git symbolic-ref --short refs/remotes/origin/HEAD` gives `origin/main` (or `origin/master`). Fall back to `main`. Use `<default>` for the branch name and `<base>` for `origin/<default>` in the checks and diff below, so the review is against the current remote `main`, not a stale local one.

## 2. Pick the branch to merge

This command merges **exactly one** branch. Never merge multiple branches, and never fall back to whichever branch happens to be checked out.

- If the user named a branch above, use it.
- Otherwise select the newest branch created by `/git-branch`. List unmerged candidates, newest first:

  ```bash
  git branch --no-merged <base> --sort=-committerdate --format='%(refname:short)'
  ```

  Take the first name that ends in `-YYYY-MM-DD-HHMMSS` (regex `-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}$`). That is the most recent `/git-branch` output.

- If no branch matches, stop and report. Do not guess, and do not merge the current branch just because it is checked out.

State the selection in your report before reviewing, for example:

`Selected branch: m0-gmail-connection-spike-2026-11-15-011025 (most recent /git-branch branch)`

Validate it:

```bash
git log --oneline <base>..<branch>           # empty → nothing to merge; stop
git merge-base --is-ancestor <branch> <base> # true → already merged; stop
git rev-parse --abbrev-ref <branch>@{u}      # must resolve to a remote branch
git rev-list --count <branch>@{u}..<branch>  # must be 0
```

If the branch has no upstream or has unpushed commits, stop and tell the user to run `/git-branch` first so the branch is backed up on `origin`. Do not merge an unpushed branch.

## 3. Read the diff

```bash
git diff --stat <base>...<branch>
git diff <base>...<branch>
git log --oneline <base>..<branch>
git log -p <base>..<branch>    # catch secrets added and later removed
```

Read the full diff. For a large branch, read it per file (`git diff <base>...<branch> -- <path>`) and open each changed file in full for context. An unavailable or unreadable diff is a failed review.

## 4. Review — blocking checklist

Review only what this branch changes. Report pre-existing issues separately and keep them out of the pass/fail decision.

**Any one of these blocks the merge:**

1. **Bugs** — wrong logic or conditions, off-by-one, null/undefined dereference, broken imports or types, incorrect state updates, race conditions, data loss.
2. **Unhandled errors** — unawaited promises, missing `await`, uncaught async errors, I/O without `try/catch`, unchecked `response.ok`/status, route handlers with no error path, swallowed errors, a missing `return` after an error response, unhandled rejections, a missing error boundary where needed.
3. **Secrets** — any real credential anywhere in the branch history or diff: private keys, API keys, tokens, passwords, database URLs with passwords, `.env` contents, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `TOKEN_ENCRYPTION_KEY`. Confirm no real env file is tracked:

   ```bash
   git ls-files | grep -E '(^|/)\.env'
   ```

   Only `.env.example` may appear.
4. **Project invariants broken** (see `CLAUDE.md`) — client-side writes instead of service-role route handlers, Gmail tokens not encrypted, hard-coded owner identity, or a schema change made outside a migration.
5. **Verification failures** — any check in step 5 failed.

**Not blockers:** style, naming, comments, refactors, and pre-existing issues outside the branch diff. List them separately and briefly.

Rules for findings:
- Verify each finding against the code before reporting it; do not report speculation.
- Give `file:line`, what is wrong, and the concrete failure scenario.
- Rank most severe first. If you cannot tell whether something is a real defect, mark it **Needs user decision** and do not merge.

### Mandatory code-reviewer pass

Always delegate the branch diff to the **`feature-dev:code-reviewer`** subagent using the `Agent` tool. This pass is required, not optional. Give it:

- the base and branch names, and the full `git diff <base>...<branch>`,
- the blocking checklist above and the project invariants in `CLAUDE.md`,
- instructions to verify findings against the code and report `file:line`, the concrete failure scenario, and severity (Blocker / High / Medium / Low), with no edits.

If the subagent is unavailable, errors, or returns no usable report, treat the review as **failed**: report that no merge happened. Verify every finding yourself against the code before it affects the decision; the subagent is a second opinion, not the decision-maker. Fold confirmed findings into the blocking list and attribute them to the reviewer pass.

## 5. Verify

Read `package.json` and run each script that exists, stopping at the first failure:

| Script | Command |
|---|---|
| `lint` | `npm run lint` |
| `typecheck` | `npm run typecheck` |
| `test` | `CI=1 npm test` (PowerShell: `$env:CI='1'; npm test`) |
| `build` | `npm run build` |

If `package.json` or these scripts do not exist, skip and say so — that is not a failure. A failing check is a failed review: report the command and output, do not fix, and do not merge.

## 6. Merge — only if every check passed

```bash
git switch <default>
git pull --ff-only origin <default>
git merge --no-ff <branch> -m "Merge branch '<branch>'"
```

- If `git switch` fails, stop.
- If `git pull --ff-only` fails, local `<default>` has diverged from `origin`; stop and report. Do not reset.
- If the merge conflicts, abort and return to the branch, then report the conflicting files. Do not resolve conflicts automatically:

  ```bash
  git merge --abort
  git switch <branch>
  ```

## 7. Update the living docs — after the merge

You reach this step only because step 6 merged, and step 6 merges only when the review passed with no blocking findings and every check passed. If anything needed fixing, you stopped before step 6: nothing was merged, and you must not touch the docs or skip ahead to this step.

The merge commit is now on local `<default>`, so the docs must describe the merged state. Run the `/change-docs` workflow now: read `.claude/commands/change-docs.md` and follow it exactly, passing `merged <branch> into <default>` as the description of what changed. It updates `Core Documentation/changelog.md`, `Core Documentation/project_status.md`, and `Core Documentation/CLAUDE.md`.

- Do not skip this because the branch was small. If change-docs' own rules find nothing to record, make no commit and go to the push below — report that.
- Do not commit, push, or stage anything while change-docs runs; it forbids those, and this step stages afterwards.
- If change-docs fails or cannot finish, stop and report. Do not push; leave the local merge commit in place for Ben to inspect.

Stage only the three living documents, review what is staged, and commit on `<default>`:

```bash
git add "Core Documentation/changelog.md" "Core Documentation/project_status.md" "Core Documentation/CLAUDE.md"
git diff --cached --stat
git commit -m "Update docs for merge of '<branch>'"
```

Never `git add -A` on the default branch. If nothing is staged, skip the commit.

Push:

```bash
git push origin <default>
```

- Never `--force`. If rejected, report and stop; the local merge commit and doc commit are safe.
- Do not delete `<branch>` locally or on `origin`.
- Leave the repository on `<default>`.

## 8. Report

**Pass:** the merge commit hash, the documentation commit hash (or that no docs changed), that `<branch>` was kept (local and remote), the push result, which checks ran, and the code-reviewer pass result (subagent ran; confirmed findings, if any).

**Fail:** start with "Not merged", list the blocking findings (yours and the reviewer's confirmed ones) with `file:line`, and confirm the branch and working tree are untouched and **no documentation was updated** (the change-docs step never ran). Tell the user to fix the findings and rerun `/git-main`; do not merge in the same run.
