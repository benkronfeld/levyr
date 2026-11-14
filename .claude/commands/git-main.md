---
description: Audit the branch against its spec milestone, then merge it to main and delete it if it passes
argument-hint: [optional branch name — defaults to the current branch]
allowed-tools: Read, Grep, Glob, Agent, Bash(node .claude/hooks/auto-code-review.js:*), Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git show:*), Bash(git rev-parse:*), Bash(git fetch:*), Bash(git ls-remote:*), Bash(git merge-base:*), Bash(git switch:*), Bash(git pull:*), Bash(git merge:*), Bash(git commit:*), Bash(git branch:*), Bash(git push:*), Bash(git remote:*), Bash(npm run:*), Bash(npm test:*), Bash(npx tsc:*)
---

# git main — audit, then merge

Check the branch against its milestone or feature requirements and only merge it to `main` when it passes. A failing box or a blocking code-review finding stops the merge; the branch is left in place.

User's argument (may be empty): $ARGUMENTS

## 0. Preconditions — stop if any fail

```bash
git status --short
git rev-parse --abbrev-ref HEAD
git fetch origin
```

Check in this order; a branch switch must never happen before the tree is confirmed clean.

- **Dirty tree:** if `git status --short` prints anything, stop and tell Ben to run `/git-branch` first. A switch would carry the uncommitted work onto the target branch. Never merge uncommitted work.
- **Validate the argument:** if it contains spaces, stop. Reject `main`, `master`, and `HEAD` in any letter case. If it names a branch that exists only on `origin`, `git switch --track origin/<name>`; if it exists in neither place, stop.
- **Switch:** if the argument names a different branch that exists locally, `git switch <branch>`.
- **Re-check the branch:** run `git rev-parse --abbrev-ref HEAD` again after any switch. If it is `main`, `master`, or `HEAD` in any case, stop — there is nothing to merge.
- **Nothing ahead of `main`:** if `git log --oneline main..HEAD` is empty, say so and offer to delete the branch.
- **Local `main` ahead of origin:** if `git log --oneline origin/main..main` is non-empty, stop. Those commits would ride along with the merge unaudited; Ben must reconcile `main` first.
- **Branch agreement with origin:** if `origin/<branch>` exists and `git log --oneline <branch>..origin/<branch>` is non-empty, fast-forward the local branch (`git merge --ff-only origin/<branch>`) before auditing; if that refuses, stop. Never audit stale code and then delete newer remote work.
- **Stale docs:** if the branch changes behavior described in `CLAUDE.md`, `project_status.md`, or `changelog.md`, stop until Ben has run `/change-docs`.

## 1. Identify what is being merged

```bash
git log --oneline main..HEAD
git diff main...HEAD --stat
```

- **Milestone branch** (`M0`–`M8`): read the matching section of `gatherer-project-spec.md` §1.6, plus the related area in §1.5.
- **Feature branch:** read spec §1.5 for the affected area and the `changelog.md` entries that describe the feature.
- **Tooling, docs, or infrastructure branch:** there is no §1.5 area for this work. Use the branch's own commits and changelog entry as the requirements, and verify every claim they make against the code.

Also read `project_status.md` for the milestone table and current state.

## 2. Automated checks

Read the scripts in `package.json` and run only what exists, in this order:

```bash
npm run lint
npm test
npm run build
```

Treat `lint`, `test`, and `build` independently:

- Run each script that exists. A failing one blocks the merge.
- Record each script that does not exist as UNVERIFIED on its own — a missing `test` is not covered by a passing `lint` and `build`.
- If `package.json` does not exist yet, record all three as UNVERIFIED.

## 3. Checklist audit

- **Milestone branch:** every checkbox in that milestone's §1.6 section is one row.
- **Feature branch:** derive 3–8 concrete checks from the affected §1.5 area and the changelog entry.
- **Tooling, docs, or infrastructure branch:** check that every referenced path exists, that command and agent front matter is valid, that documented commands match what is wired in `.claude/`, and that the changelog's claims match the diff.
- If no check can be derived, say so and stop — an empty audit is never a pass.

For each box, inspect the actual code — routes, components, migrations, tests, config. A file existing is not proof the behavior works. Assign:

- **PASS** — the behavior is implemented in the code.
- **FAIL** — the code contradicts the box, is missing, or is stubbed out.
- **UNVERIFIED** — cannot be proven from the repo: deployed-only checks (Vercel, live Gmail, day-8 token, real sends), manual UI checks, or external accounts.

Then run the `code-reviewer` subagent over `git diff main...HEAD` and fold its findings into the report. The reviewer reports only — never let it edit anything. Its Blocker or High findings and any `Needs fixes` verdict are merge gates, not commentary.

## 4. Decide

Report a table: checkbox → verdict → evidence (`file:line`, or the reason it cannot be checked from the repo).

- **Any FAIL from the checklist, or any Blocker or High finding / `Needs fixes` verdict from `code-reviewer`:** do not merge. Do not delete the branch. Stop and list exactly what is missing.
- **No FAIL and no Blocker, but some UNVERIFIED:** list them and ask Ben once to confirm the merge. Merge only on an explicit yes.
- **No FAIL, no Blocker, no UNVERIFIED:** continue straight to step 5.
- **Empty audit table:** treat it as UNVERIFIED at best, never as a pass.

## 5. Merge

Only after step 4 allows it:

```bash
git switch main
git pull --ff-only origin main
git merge --no-ff <branch> -m "Merge <branch>"
git push origin main
```

**Merge gate.** The `pre-merge-commit` hook checks the merge result. Step 3 already ran `code-reviewer` over `git diff main...HEAD`, so when the merge is blocked:

1. Read the fingerprint Git prints.
2. Run `node .claude/hooks/auto-code-review.js --mark-reviewed <fingerprint>`.
3. Complete the half-finished merge with `git commit --no-edit` — do **not** re-run `git merge` while `MERGING`.
4. Continue with `git push origin main`.

If Ben declines the merge after seeing the gate, run `git merge --abort` and leave the branch intact.

If any other step fails — conflict, diverged `main`, rejected push — stop. Leave the branch intact and report the error. Never force-push, never resolve a conflict silently, never skip hooks, never merge a different branch than the one audited.

If the local merge succeeds but `git push origin main` fails, do not delete the branch and do not rerun the whole command. The only recovery is to fix the cause and retry exactly `git push origin main`; the branch stays until that push succeeds.

## 6. Clean up

Only after the merge commit is pushed:

```bash
git fetch origin
git branch -d <branch>
```

- Use `-d`, never `-D`. If the local delete refuses, the branch was not merged — stop and report.
- If `git ls-remote --heads origin <branch>` is empty, the branch was never pushed — skip the remote delete.
- Otherwise, before deleting the remote branch, require that its tip is contained in `main`:

```bash
git merge-base --is-ancestor origin/<branch> main
```

If that fails, stop — deleting would discard work that exists only on the remote. Only then:

```bash
git push origin --delete <branch>
```

## 7. Report

- The audit table with PASS / FAIL / UNVERIFIED counts and every box that did not pass.
- The merge commit and the pushed `main`.
- The deleted local and remote branches.
- Anything still UNVERIFIED that Ben must check on the deployed app.
