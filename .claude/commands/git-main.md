---
description: Review the newest /git-branch branch (or a named branch), fix blocking and important findings in a bounded loop, then merge it to main, update the living docs to reflect the merge, and push only when a full cycle is clean
argument-hint: [optional: branch to merge] [--max-cycles N]
allowed-tools: Read, Write, Grep, Glob, Edit, Agent, Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git show:*), Bash(git rev-parse:*), Bash(git remote:*), Bash(git symbolic-ref:*), Bash(git fetch:*), Bash(git ls-files:*), Bash(git merge-base:*), Bash(git rev-list:*), Bash(git branch:*), Bash(git switch:*), Bash(git checkout:*), Bash(git pull:*), Bash(git merge:*), Bash(git add:*), Bash(git commit:*), Bash(git push:*), Bash(git cat-file:*), Bash(git restore --staged:*), Bash(npm run lint:*), Bash(npm run typecheck:*), Bash(npm test:*), Bash(npm run build:*)
---

# git main — review, fix, and merge to main

This is the only path to the default branch. It selects one branch, then repeats a bounded cycle: review the branch, fix what blocks or materially matters, commit and push the fixes on the same branch, and review again. It merges only after a cycle whose review is clean and whose checks pass. After the merge it updates the living docs so they reflect the merge, commits them on the default branch, and pushes.

User arguments (may be empty): $ARGUMENTS

## Loop at a glance

```
max_cycles = 3, or --max-cycles N (N = 1..6)
switch to <branch>; verify a clean tree, an upstream, and no unpushed commits
cycle = 0
repeat:
  cycle += 1
  review <branch>: the /review-branch procedure plus this command's checklist
  if a finding needs a product decision: stop and ask
  if fix-now findings:
      if cycle >= max_cycles: stop, unmerged
      fix; run every check; fix any check failure too
      commit and push on <branch> through the /git-branch procedure
      if nothing was committed: stop (no progress)
      if the same finding survived its fix: stop
      continue
  run every check
  if a check fails:
      if cycle >= max_cycles: stop, unmerged
      fix it (never weaken the check); commit and push
      if nothing was committed: stop
      continue
  break
merge, update the docs, push, report
```

`max_cycles` counts review passes, not fixes. The last permitted pass is verification-only: if it is not clean, stop unmerged rather than commit a fix nobody reviewed.

## Hard rules

- Never force-push, never `git reset --hard`, never discard uncommitted work, never rewrite published history.
- Never delete the branch — locally or on `origin`. It is the backup.
- Never merge with a dirty working tree, a failed check, or an unresolved fix-now finding.
- Fixes are committed only on the selected branch, through the `/git-branch` procedure. The only commit this command creates on the default branch is the post-merge documentation commit in step 8.
- Never make a check pass by weakening it: do not delete or skip tests, loosen assertions, add lint/typecheck suppressions, or edit the git guard. A fix must make the code correct.
- Never change product behavior to satisfy a finding unless the finding is an unambiguous defect and the fix preserves the intended behavior. If a fix needs a product or design decision, stop and ask.
- Review only what the branch changes. Pre-existing issues outside the diff are notes, never fixes.
- Stop and report on every failure that is not a fixable finding; do not improvise around it.
- Use only an existing local branch, verified with `git rev-parse --verify refs/heads/<branch>`; never interpolate unvalidated text into a git command.

## Fix-now vs note vs decision

**Fix now** — the only reasons this command edits code:

- anything on the blocking checklist in step 4;
- any Blocker or High finding from the review;
- any Medium finding that names a concrete failure scenario in code this branch changed, breaks a project invariant, or would fail a check;
- any failing `lint`/`typecheck`/`test`/`build`.

**Note and continue** — report at the end, do not edit:

- Low findings;
- style, naming, comments, refactors, test wording, and speculative additions (for example, more opt-out matcher phrases) with no concrete failure;
- pre-existing issues outside the branch diff.

**Needs user decision** — stop and ask before editing anything. Never guess at a product or design choice.

## 1. Preconditions

| Check | Command | Required result |
|---|---|---|
| Repository | `git rev-parse --is-inside-work-tree` | `true` |
| Remote exists | `git remote` | includes `origin` |
| Clean tree | `git status --porcelain` | empty |
| No operation in progress | `git status` | no merge, rebase, cherry-pick, or revert |
| Remote state | `git fetch origin` | succeeds |

If the tree is dirty, stop and list the files; do not commit, stash, or discard them. Tell Ben to run `/git-branch` first. The loop commits only the fixes it makes itself.

Parse the arguments: a branch name and/or `--max-cycles N`. Default `max_cycles` is 3; reject any value outside 1–6.

Default branch: `git symbolic-ref --short refs/remotes/origin/HEAD` gives `origin/main` (or `origin/master`). Fall back to `main`. Use `<default>` for the branch name and `<base>` for `origin/<default>` in the checks and diff below, so the review is against the current remote `main`, not a stale local one.

## 2. Pick the branch and pin it

This command merges **exactly one** branch. Never merge multiple branches, and never fall back to whichever branch happens to be checked out.

- If the user named a branch above, use it.
- Otherwise select the newest branch created by `/git-branch`. List unmerged candidates, newest first:

  ```bash
  git branch --no-merged <base> --sort=-committerdate --format='%(refname:short)'
  ```

  Take the first name that ends in `-YYYY-MM-DD-HHMMSS` (regex `-[0-9]{4}-[0-9]{2}-[0-9]{2}-[0-9]{6}$`). That is the most recent `/git-branch` output.

- If no branch matches, stop and report. Do not guess.

Set `branch=<name>` and never change it for the rest of the run. State the selection in your report before reviewing, for example:

`Selected branch: m0-gmail-connection-spike-2026-11-15-011025 (most recent /git-branch branch)`

Validate it:

```bash
git log --oneline <base>..<branch>           # empty → nothing to merge; stop
git merge-base --is-ancestor <branch> <base> # true → already merged; stop
git rev-parse --abbrev-ref <branch>@{u}      # must resolve to a remote branch
git rev-list --count <branch>@{u}..<branch>  # must be 0
```

If the branch has no upstream or has unpushed commits, stop and tell the user to run `/git-branch` first so the branch is backed up on `origin`. Do not merge an unpushed branch.

Switch to the branch and confirm the tree is still clean:

```bash
git switch <branch>
git status --porcelain
```

If the switch fails, stop. Never fix code on the default branch.

## 3. Read the diff — at the start of every cycle

```bash
git diff --stat <base>...<branch>
git diff <base>...<branch>
git log --oneline <base>..<branch>
git log -p <base>..<branch>    # catch secrets added and later removed
```

Read the full diff. For a large branch, read it per file (`git diff <base>...<branch> -- <path>`) and open each changed file in full for context. An unavailable or unreadable diff is a failed review. Re-read it each cycle: a fix adds commits.

## 4. Review — the gate, every cycle

1. Read `.claude/commands/review-branch.md` and follow it exactly with `<branch>` as its argument. That procedure is read-only and includes the `feature-dev:code-reviewer` subagent. Its verdict is an input; the fix-now rules above are the decision.
2. Do this command's own blocking-checklist review.
3. Verify every finding against the code yourself; fold duplicates.
4. Classify each finding as **fix now**, **note**, or **needs user decision**.

**Any one of these blocks the merge:**

1. **Bugs** — wrong logic or conditions, off-by-one, null/undefined dereference, broken imports or types, incorrect state updates, race conditions, data loss.
2. **Unhandled errors** — unawaited promises, missing `await`, uncaught async errors, I/O without `try/catch`, unchecked `response.ok`/status, route handlers with no error path, swallowed errors, a missing `return` after an error response, unhandled rejections, a missing error boundary where needed.
3. **Secrets** — any real credential anywhere in the branch history or diff: private keys, API keys, tokens, passwords, database URLs with passwords, `.env` contents, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`, `TOKEN_ENCRYPTION_KEY`. Confirm no real env file is tracked:

   ```bash
   git ls-files | grep -E '(^|/)\.env'
   ```

   Only `.env.example` may appear.

4. **Project invariants broken** (see `CLAUDE.md`) — client-side writes instead of service-role route handlers, Gmail tokens not encrypted, hard-coded owner identity, a schema change made outside a migration, or anything that could double-send or email a replied, bounced, or unsubscribed contact.
5. **Verification failures** — any check in step 6 failed.

Rules for findings:
- Verify each finding against the code before reporting it; do not report speculation.
- Give `file:line`, what is wrong, and the concrete failure scenario.
- Rank most severe first. If you cannot tell whether something is a real defect, mark it **Needs user decision** and stop.

## 5. Fix review findings — then restart the cycle

Reach this step only when step 4 produced at least one fix-now finding and `cycle < max_cycles`.

1. You are on `<branch>`; confirm with `git branch --show-current`.
2. Fix every fix-now finding in the code. Add or adjust tests to prove each fix. Do not weaken existing tests.
3. Run the full check set from step 6. If a check fails, fix that failure too and rerun the set once. If it still fails, stop without committing and report the dirty files — never weaken the check.
4. Commit and push through the `/git-branch` procedure: read `.claude/commands/git-branch.md` and follow it exactly, passing the branch's slug (the part of `<branch>` before `-YYYY-MM-DD-HHMMSS`) as its note, plus these overrides:
   - reuse the current `<branch>`; never create a new branch and never ask;
   - commit only the fix changes — do not stage unrelated files.
5. If the procedure reports "Nothing to commit", no fix was applied: stop and report. Do not burn another cycle on the same tree.
6. Compare the findings you just fixed with the previous cycle's. If the same file and the same problem survived its fix (line numbers may shift), stop: the loop is not converging.
7. Go back to step 3 and step 4. The next review pass sees the new commits.

## 6. Verify — when step 4 has no fix-now findings

Read `package.json` and run each script that exists, stopping at the first failure:

| Script | Command |
|---|---|
| `lint` | `npm run lint` |
| `typecheck` | `npm run typecheck` |
| `test` | `CI=1 npm test` (PowerShell: `$env:CI='1'; npm test`) |
| `build` | `npm run build` |

If `package.json` or these scripts do not exist, skip and say so — that is not a failure. If the same commit already passed this set and no file changed since, reuse that result instead of rerunning it.

A failing check is fix-now work, not a merge blocker to report and abandon:

- If `cycle >= max_cycles`, stop unmerged and report the failure.
- Otherwise fix the failure without weakening the check, commit and push on `<branch>` through the `/git-branch` procedure (same overrides as step 5), then return to step 4. If nothing was committed, stop.

## 7. Merge — only when a full cycle is clean

Reach this step only when step 4 had no fix-now findings and every check in step 6 passed on the current commit.

```bash
git status --porcelain                 # must be empty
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

## 8. Update the living docs — after the merge

You reach this step only because step 7 merged, and step 7 merges only after a clean cycle with every check passing. If anything needed fixing and could not be verified clean, you stopped before step 7: nothing was merged, and you must not touch the docs or skip ahead to this step.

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

## 9. Report

**Pass:** the branch, the number of cycles run, the findings fixed (each as `file:line` plus one line), the findings deferred (Low/style/pre-existing), the merge commit hash, the documentation commit hash (or that no docs changed), that `<branch>` was kept (local and remote), the push result, and which checks ran.

**Stop before merge:** start with "Not merged", the number of cycles run, the remaining fix-now findings with `file:line`, and why it stopped (cycle cap, non-converging finding, needs user decision, failed check, or an operational failure). Confirm the branch is intact and **no documentation was updated** (the change-docs step never ran). Tell the user what remains and that they can fix it, run `/git-branch`, and rerun `/git-main`.
