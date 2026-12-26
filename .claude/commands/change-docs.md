---
description: Update CLAUDE.md, project_status.md, and changelog.md to match the latest code changes
argument-hint: [optional: what changed, or which area to document]
allowed-tools: Read, Grep, Glob, Edit, Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git show:*)
---

# change docs — keep the living documents true

Bring `Core Documentation/CLAUDE.md`, `Core Documentation/project_status.md`, and `Core Documentation/changelog.md` in line with what the code now does. The core documents live in `Core Documentation/`; the root `CLAUDE.md` is only a pointer to the full instructions.

User's note (may be empty): $ARGUMENTS

## Ground rules

- **Facts come from the repo.** Use `git status`, `git diff`, `git log`, and the source files. Never describe something you did not see in the code or history.
- **Minimal edits.** Change only what the latest work made stale. Do not rewrite, restyle, or "improve" prose that is still true.
- **Read before you edit.** Read each document fully first — they are hand-maintained and each has its own scope.
- **Three different jobs.** `changelog.md` is a timeline, `project_status.md` is a progress snapshot, `CLAUDE.md` is standing instructions for future sessions. Do not paste the same paragraph into all three.
- **Verify every claim.** Paths, commands, table and column names, routes, and env vars you write must exist. If you cannot confirm something, leave it out.
- No secrets, no `.env` contents, no speculation about what the user will do next.
- Do not commit, push, or run `git add`.

## 1. Establish what changed

```bash
git status --short
git diff
git log --oneline -15
git log -1 --format=%H -- changelog.md   # last time the docs were updated
```

If the working tree is clean, inspect the most recent commits with `git show --stat` instead. Use the user's note above to focus when it is present.

**Stop here** if nothing in the code changed since the last changelog entry and the note adds nothing — say so and make no edits.

## 2. changelog.md — the timeline

- Follow the format defined at the top of the file: `## YYYY-MM-DD — Short title`, then bullets labelled **Added** / **Changed** / **Removed** / **Fixed**, **Why**, **Where**.
- Newest first, directly under the `---` separator.
- One entry per run. If the newest entry already covers this work, extend it instead of adding a second.
- Correct an old entry only when a fact in it is now wrong (renamed file, moved URL, changed table).
- Significant changes only — not every commit, and no routine refactors.

## 3. project_status.md — the snapshot

- Preserve the existing structure and headings; update in place.
- Refresh: snapshot date, what was built, current progress, the last stopping point, and next actions.
- Milestones M0–M17 count as done only when verified on the deployed Vercel app. Anything less is in progress.
- Next actions must be concrete and ordered, not a wish list.
- This file stays a current snapshot — it does not accumulate history.

## 4. CLAUDE.md — the standing instructions

- Read it fully first. It loads into every future session, so a wrong line is worse than a missing one.
- Update the sections the change made stale: "Current state of the repo", "Commands", "Architecture Summary", "Data model gotchas", "Conventions", "Design Style Guides", "Slash Commands".
- Keep the existing voice: terse, factual, imperative. No changelog prose, no dates, no history.
- Add a gotcha only when the code proves it — for example a constraint that actually exists in a migration.
- Do not expand a section just because you touched it. Every added line costs context in every later session.

## 5. Check your work

Re-read `git diff` for all three files before reporting. For every sentence you added or changed, you must be able to point at the code, migration, or commit that supports it.

Then report in three to five lines: which files changed and one line on what each now says. If you changed nothing, say why.
