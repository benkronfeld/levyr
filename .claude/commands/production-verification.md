---
description: Verify the newest merged milestone that still needs it against the live production app with Playwright, clean up after itself, and record a passing run in the living docs
argument-hint: [optional: milestone such as M5 | --allow-live-send | --allow-provider-calls | --reverify]
allowed-tools: Read, Grep, Glob, Edit, ToolSearch, Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git show:*), Bash(git rev-parse:*), Bash(git remote:*), Bash(git fetch:*), Bash(git ls-files:*), Bash(git merge-base:*), Bash(git branch:*), Bash(curl:*), mcp__playwright__browser_navigate, mcp__playwright__browser_navigate_back, mcp__playwright__browser_snapshot, mcp__playwright__browser_find, mcp__playwright__browser_click, mcp__playwright__browser_type, mcp__playwright__browser_fill_form, mcp__playwright__browser_select_option, mcp__playwright__browser_press_key, mcp__playwright__browser_hover, mcp__playwright__browser_drag, mcp__playwright__browser_drop, mcp__playwright__browser_wait_for, mcp__playwright__browser_tabs, mcp__playwright__browser_resize, mcp__playwright__browser_evaluate, mcp__playwright__browser_take_screenshot, mcp__playwright__browser_console_messages, mcp__playwright__browser_network_requests, mcp__playwright__browser_network_request, mcp__playwright__browser_handle_dialog, mcp__playwright__browser_file_upload, mcp__playwright__browser_emulate_media, mcp__playwright__browser_close
---

# production verification — prove the milestone on the deployed app

"Done" for every milestone means verified on the deployed Vercel app, not locally (`Core Documentation/CLAUDE.md`). This command runs that verification with the **Playwright MCP** against production, cleans up every fixture it created, and — only when the run passes — records the result in the living docs through the `/change-docs` workflow.

It defaults to the **newest merged milestone that is not yet production-verified**. If that milestone is already verified, it verifies the **oldest merged milestone that still needs production evidence**. It never starts a milestone that is not merged.

User input (may be empty): $ARGUMENTS

## Hard rules

- **Production holds real data.** Ben's real leads, companies, sequences, mailboxes, and settings are behind this URL. Read before you click, and never improvise a destructive action.
- **Default is read-only.** Writes are allowed only for fixtures this run creates, tagged with the run token, and deleted in cleanup. Never edit or delete a record this run did not create.
- **No email is sent unless `--allow-live-send` is present and Ben confirms the exact test addresses in this run.** A sequence launch creates sendable messages and the tick runs every minute — never launch one without that flag and confirmation. Sending is not the default and is never inferred.
- **Paid provider calls are off by default.** A Finder search or LinkedIn import spends Generect/Tavily/DeepSeek credit and may write a `found_emails` cache row this run cannot delete. Run one only when `--allow-provider-calls` is present **and** Ben names the exact lookup in this run; never pick a real prospect's name or domain yourself.
- **Test data only.** Non-sending fixtures use `pv-<run-token>-<n>@example.com` (reserved, undeliverable) and obviously fake names. A flow that can send may use only Ben's own plus-addressed mailbox (`<owner-local>+pv-<run-token>@gmail.com`) or a dedicated test mailbox Ben names in this run. Never a real prospect, never an external person, never a connected mailbox as the recipient.
- **Never read, print, or enter a secret.** The only values read from `.env` are `PIXEL_BASE_URL` and, if needed to confirm identity, `OWNER_EMAIL`. Never read `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `TOKEN_ENCRYPTION_KEY`, `GOOGLE_CLIENT_SECRET`, or any other key. Never enter the `/spike` unlock key, never call `/api/cron/*` with the secret, never click Connect/Reconnect on a mailbox (that resets `token_issued_at` and destroys the M0 day-8 evidence), never disconnect a mailbox.
- **Never** commit, stage, push, merge, or switch branches; never touch git history or the remote. Read-only git only.
- **Never leave a session or a fixture behind.** Sign out and verify zero residue (step 8).
- **Docs change only on a passing run.** A failed or partial run leaves `CLAUDE.md`, `project_status.md`, and `changelog.md` untouched.
- **Stop and report** on any unavailable tool, unreachable app, stale deployment, or failed safety precondition. Do not route around it.

## 1. Preconditions

1. **Playwright MCP.** The tools are usually deferred. Load the ones you need first:

   `ToolSearch` → `select:mcp__playwright__browser_navigate,mcp__playwright__browser_snapshot,mcp__playwright__browser_click,...` (the frontmatter lists every Playwright tool this command may use).

   If the Playwright server is unavailable, stop — do not substitute another browser tool for this command.

2. **Repository state.**

   ```bash
   git rev-parse --is-inside-work-tree     # true
   git fetch origin
   git log -1 --format='%h %s' origin/main
   git status --porcelain
   ```

   Record `origin/main` HEAD as the **assumed deployed commit**. A dirty tree is fine (this command changes no code), but say so in the report.

3. **Production URL.** Read `PIXEL_BASE_URL` from `.env` (strip quotes and any trailing slash). If it is missing or not an `https://` URL, ask Ben for the production origin and stop until he gives it. Never hard-code a URL in this command.

4. **Reachability.** Navigate to `<url>/leads`. Expected: either `/login?next=...` (signed out) or the People page (signed in). A 5xx, a Vercel error page, or an SSO wall is a stop: report it and change nothing.

5. **Deployment freshness.** The target milestone's flagship route must exist and show its real surface (for example `/sequences` must show the all-sequences table, not the old placeholder). If production looks older than the merged code, stop with "production is stale — deploy `main` first". Never verify an older build as if it were the milestone.

## 2. Pick the milestone

Read the milestone table and the `### M<n> criteria` tables in `Core Documentation/project_status.md`.

- **Merged** = the milestone row says merged / complete / in progress and its code exists on `origin/main`; it is **not** "Not started".
- **Complete** = the milestone row's status says **Complete**. That is the only signal that nothing is left to verify: every criterion is either verified on production or is a local-only check (such as M3's renderer unit tests) that production cannot observe. "In progress", "Merged … not production-verified", and "Not started" all mean **not Complete**.
- Let **L** be the highest-numbered merged milestone.
  - If L is not Complete → verify **L**.
  - Otherwise verify the **lowest-numbered** merged milestone that is not Complete.
  - If none qualifies → say "Every merged milestone is production-verified; nothing to verify" and stop.

If Ben named a milestone in `$ARGUMENTS` (for example `M5` or `5`), use it only after confirming its milestone row is merged and — when the row or `project_status.md` names a merge commit — `git merge-base --is-ancestor <sha> origin/main` succeeds; otherwise stop.

Report the selection explicitly, for example:

`Verifying M5 — newest merged milestone not yet production-verified — against https://<host> at origin/main <sha>.`

## 3. Scope the criteria

From the chosen milestone's criteria table, classify each criterion:

| Class | Meaning | Counts as |
|---|---|---|
| **Safe** | Observable in the browser with test fixtures and no sending | PASS / FAIL |
| **Live-send** | Needs a real email sent or a sequence launched | DEFERRED unless `--allow-live-send` + Ben confirms |
| **Paid** | Needs a Finder/Tavily/DeepSeek call (credit spent, possibly an undeletable cache row) | DEFERRED unless `--allow-provider-calls` + Ben names the lookup |
| **Time** | Needs elapsed time (day-8 token, multi-day sequence steps) | DEFERRED |
| **External** | Needs a secret, the database directly, or a dashboard (cron secret, concurrent-claim SQL, Vercel/Supabase logs) | DEFERRED, name who/what must check it |

Rules:

- A deferred criterion is **not** a pass. Never mark one verified from a local run, a unit test, a database query, or an assumption.
- A criterion with **any** unverified sub-part is **DEFERRED**, not PASS — record the parts this run observed in the evidence text and name the rest.
- **Skip a criterion whose evidence already records production verification from a prior run**, and skip local-only checks. Re-verify them only with `--reverify` or when Ben explicitly asks for a regression run. This is what keeps a second run from stacking duplicate changelog entries.
- If every criterion is either already verified or deferred, there is nothing to verify: go to step 7's **BLOCKED** outcome instead of re-running the UI.
- Only what this run observed on production counts as production evidence.
- Verify each failure once more before calling it a failure; a flaky timing issue is not a product failure, but say so.
- If a criterion cannot map to anything you can see in the UI, say so and defer it rather than inventing a check.

## 4. Open the browser and authenticate

1. Load the Playwright tools if step 1 deferred them.
2. Open a **new tab** for this run; leave Ben's other tabs alone. `browser_resize` to 1440×900.
3. Navigate to `<url>`. If the login page appears:
   - Do **not** ask for the password in chat and do not read one from any file.
   - Tell Ben: "Sign in as the owner in the browser window, then tell me to continue." Wait for the nav to appear (`browser_wait_for` on the nav or a short `browser_snapshot` poll).
   - If the session is already signed in, confirm the account is the owner (`OWNER_EMAIL` from `.env`) before testing owner-only surfaces. If it is a different account, stop.
4. If the owner session is rejected while the login succeeds, stop and report "production auth/env misconfiguration" — this is the known Preview-environment failure mode and must not be worked around.
5. Confirm the shell: nav with Leads / Sequences / Finder, Settings gear pinned at the bottom.

## 5. Run the checks

Exercise the app the way a user would: navigate, snapshot, click by role/name, type, and assert on what renders. Prefer `browser_snapshot` over screenshots; take a screenshot only of a failure (Playwright MCP writes it under `.playwright-mcp/`, which is git-ignored).

### Common checks (every milestone)

- **Tab titles** on each route the milestone owns (`browser_snapshot` or page title check). Each route must set its own title.
- **Console health**: `browser_console_messages` — record uncaught errors and React/Next warnings. A console error is a finding unless it is clearly unrelated noise you can name.
- **Network health**: `browser_network_requests` — unexpected 4xx/5xx responses are findings. Expected 401s from boundary checks are not.
- **Responsive**: `browser_resize` 375×812 on the flagship page; no horizontal page scroll, header and primary action usable.
- **Unauthenticated boundary** (read-only): from the page context, fetch a protected API without cookies and confirm 401, and a protected page redirects to `/login`. Use `browser_evaluate`:

  ```js
  fetch("/api/sequences", { credentials: "omit", redirect: "manual" }).then(r => r.status)
  ```

  Never use this to perform a write.
- **Public probes** (read-only, no secrets) may use `curl -i` for endpoints a browser cannot exercise (custom User-Agent, HEAD): `POST /api/cron/tick` and `POST /api/cron/poll` without `Authorization` must be 401 (a `GET` returns 405 by design — both routes are POST-only); `/api/t/o/<unknown-token>` must return a 1×1 GIF; HEAD must behave. Never attach the cron secret.

### Per-milestone plans

Use the criteria table as the source of truth; these are the routes, fixtures, and flows that produce the evidence. Adapt to the labels actually rendered, and note any adaption.

**M0 — Gmail spike, production round trip.**
- Safe: `/settings` lists both mailboxes as active with their daily cap and token age; record the age and any “day-8 check due” label. That is context for the manual check, not the check itself.
- Forbidden: Connect / Reconnect / Disconnect, `/spike` unlock (needs `CRON_SECRET`), any send.
- Deferred: criteria 1–4 need live sends (test email, reply, bounce) → `--allow-live-send` and Ben present; criterion 5 is the day-8 refresh-token test → Ben runs **Test refresh token** in `/spike` himself (this command must not enter the key).

**M1 — auth, shell, theme.**
- Unauthenticated boundary (above), owner sign-in, non-owner rejection is a manual/account action (defer if no non-owner account exists; never create one in production).
- Nav collapses to icons and expands on hover/focus; Settings gear pinned bottom; sub-page column renders; mobile drawer opens at 375px.
- Computed body font includes Inter; `--brand` resolves to `#229DC8`; the logo renders in the nav.
- Tab titles on the main routes.

**M2 — Leads and Companies.**
- Create a test folder and a people list plus a companies list; confirm a folder delete warns and moves its list to Unfiled on cleanup.
- Add three test leads (`pv-<token>-n@example.com`) and one test company; optional fields blank; edit a cell by double-click; a single click on the name opens the edit dialog.
- Duplicate email (case-different) shows the "A lead with this email already exists." message.
- A lead belongs to two test lists; live search filters and the no-match state renders.
- Company tag: create, apply, pick a color from the "…" menu, reopen to confirm persistence.
- Row selection is page-scoped; bulk Add to list / Remove from list / Delete work; sidebar and table drag-reorder work with the run's test rows.
- Defer the 5,000-row pagination seed unless Ben asks for it (slow and unnecessary for a routine run); a normal page-1/page-2 check is enough.
- Cleanup: delete test leads, company, tag if created for the test, lists, and folder; confirm zero residue.

**M3 — Templates.**
- Create a template with a name, subject, rich body (bold/italic/list), a link, an image by URL, and an attribute insert with a fallback; save; reopen and confirm the HTML and `{{attribute}}` tokens persisted.
- Do **not** exercise computer uploads on production by default: `POST /api/uploads` writes an object into the public `email-attachments` bucket and the app has no delete path, so it would leave residue this run cannot clean up. Defer uploads unless Ben explicitly accepts the leftover objects and removes them himself.
- Create a subjectless template (follow-up case): blank subject saves, the list shows the body text under the name, and editing it does not resurrect a subject.
- Edit and delete the test templates; confirm the list updates.
- Editor has no preview; 375px stacks cleanly.

**M4 — scheduler, sending engine, Settings.**
- Settings: mailboxes render with daily caps; suppression list renders; defaults render days/start/end/timezone.
- Suppression: add `pv-<token>@example.com`, confirm it lists, remove it, confirm zero residue.
- Defaults: capture every current value exactly, change one value, save, reload to confirm, restore the exact values, reload to confirm. If any step fails, restore immediately and report.
- Mailbox daily cap: capture, edit, save, restore. Never disconnect/reconnect/pause.
- `POST /api/cron/tick` 401 without the secret (GET is 405 by design); public pixel behavior with `curl` (GIF, content type, unknown token, HEAD).
- Deferred: everything that needs a real send (preflight suppression, stop-on-reply, DSN bounce, retries, cap/gap logs) and every claim/concurrency check that needs the database.

**M5 — Sequences UI.**
- `/sequences`: Name / Status / Progression / Created / Performance / Actions headers; no Category column; Draft pill for a draft; table fits 1440px with long values; 375px page usable.
- Wizard (`/sequences/new`): Audience stage → **Choose list** popup (grouped, searchable, member counts) → People-shape table. Selection starts empty; selections survive switching lists; suppressed rows are disabled with a reason (create one by adding a test email to suppression first, then remove it). Select the test leads.
- Email content: a template step (subject-bearing opener) and a subjectless template or blank-subject custom follow-up; formatting and an attribute insert; removing a middle step and saving; Custom ↔ Template switching restores each step's own content. Link and image-by-URL insert are fine; skip computer uploads for the same public-bucket reason as M3.
- Preview: per-recipient subject/body edit in place, Save / Cancel / Reset to step; an override survives a reload; a partially edited card does not leak to another recipient.
- Settings stage: include-optout toggle persists on reload; window days/start/end/timezone render from the sequence or defaults.
- Save the draft; reload `/sequences/<id>/edit` and confirm the audience, steps, and settings restored (the snapshot persisted).
- Validation: a subjectless template as the opener is blocked; empty name/audience shows field errors; invalid template ids are rejected.
- The all-sequences row shows Draft and its step segments; open the detail page and confirm derived state.
- Deferred unless `--allow-live-send`: launch, Active/Finished rows, locked edits after launch, the 3-step multi-day send, the unsubscribe footer on a delivered email, and the public `/u/<token>` unsubscribe POST (needs a token from a sent message). Test invalid-token handling of `/u/<invalid>` safely.
- Criterion 4 is also the deferred M4 live sign-off (stop-on-reply, bounce, retry, cap/gap logs). Record it once under M5 and cross-reference M4 rather than marking M4 separately.
- Cleanup: delete the test sequence (Delete action, confirm), then templates, leads, lists, folder, and suppression entry; zero residue.

**M6 — Inbox and Engagement.**
- `/sequences/inbox`: the reply list shows sender, sequence, and relative time; the sequence filter narrows it server-side. Open a reply and confirm the two-pane thread and the sandboxed HTML body. Do **not** send a reply unless `--allow-live-send` and Ben confirms the recipient.
- `/sequences/<id>`: Overview shows the header, sender, days, window, timezone, audience, state, opt-out line, and step timeline; Performance shows the counts and rate colors; Engagement lists every contact as Replied / Opened / Not engaged with last activity, and a draft shows the empty state.
- Boundaries (read-only): the four new routes return 401 without cookies; an unknown thread returns 404 in an owner session. Do not create fixtures for these checks.
- Deferred: a real inbound reply within ~6 minutes, a reply landing in the same Gmail thread, and own-reply classification are live-send paths. Use `--allow-live-send` with Ben's plus-address only for the send criterion.

**M7 — Finder and LinkedIn lead import.**
M7 is merged (`4dc973e`, in `origin/main`). Its criteria are the eight bullets under **“M7. Finder and LinkedIn lead import”** in spec §1.6; `project_status.md` carries a milestone row, not a criteria table.
- Safe: People → **Add lead → Find email** renders the Full name and Company domain or LinkedIn URL form. Empty submit shows “Enter a name.” / “Enter a company domain.”; `acme` shows “Enter a company domain like acme.com.” — all client-side, no request issued.
- Safe: People → **Import lead** rejects a non-LinkedIn URL with “Paste a linkedin.com URL.” and a company URL with “That looks like a company page. Use a LinkedIn profile URL.”, inline, with the dialog still usable. Nothing is written (recheck the list count) and no provider is called.
- Paid (deferred by default; `--allow-provider-calls` + Ben names the lookup): the Search result and cache hit, valid/`accept_all`-only display, **Add to <list>**, the three-sentence bio and its cache, Tavily-failure degradation, the Generect status spot-check, and the LinkedIn import happy path. A lookup writes an undeletable `found_emails` row.
- Local-only: the provider interface (`lib/finder/provider.ts`) is a code fact, not production-observable.
- Cleanup for an approved lookup: delete the lead it adds; report the `found_emails` row by id because the app cannot delete it.

**M8–M17** are not started and have nothing to verify on production.

### Paid provider calls — only with `--allow-provider-calls`

- One lookup, using the exact name/domain or LinkedIn URL Ben names in this run; never a real prospect he did not name.
- Record what the call spent and the `found_emails` row it wrote; the app has no delete path, so report the residue.
- Do not repeat a lookup just to prove the cache; repeat only if the first succeeded and Ben agrees.

### Live sends — only with `--allow-live-send`

If and only if the flag is present **and** Ben confirms the exact recipient addresses in this run:

- Use only Ben's plus-addresses or a test mailbox he names; never the connected mailbox's own address as recipient (the poll treats own mail as `own` and ignores it for reply detection).
- Create the smallest sequence that proves the criterion (one step first), with `include_optout` on if the criterion needs the footer, and test leads only.
- Pause immediately after launch if anything looks wrong; report at once.
- Observe step 1 only. Steps that need days of waiting stay deferred — never fake or fast-forward them.
- At cleanup, pause and delete the sequence; confirm it is gone. Never leave an active sequence behind.
- If a real send reaches an unexpected address, stop the run, pause the sequence, and report before doing anything else.

## 6. Evidence

Keep a running table. One row per criterion (and one per common check):

| # | Check | Expected | Observed | Verdict | Artifact |
|---|---|---|---|---|---|

Verdicts are **PASS**, **FAIL**, or **DEFERRED** (with the reason class from step 3). For each FAIL include the route, the exact control/step, what rendered, and the console/network evidence; screenshot failures only. Never record passwords, cookies, session tokens, tracking tokens, or personal email addresses in the report.

## 7. Decide the verdict

- **PASS** — at least one production-observable criterion was verified in this run, every in-scope Safe criterion passed, every common check passed, cleanup succeeded, and every remaining criterion is explicitly DEFERRED with a reason. Deferred criteria mean the milestone is *partially* verified, not complete.
- **BLOCKED** — nothing was verifiable in this run: every criterion is already verified, or every remaining one needs a live send, elapsed time, or a secret/database check. Do not call it a pass and do not edit the docs; report the exact action Ben must take.
- **FAIL** — any Safe criterion or common check failed, or cleanup left residue. Do not update the docs.

Do not call the run a pass because most checks passed; name every failure.

## 8. Cleanup — always, pass or fail

Run teardown even after a failure, best effort and in this order:

1. Pause and delete every test sequence this run created.
2. Delete test templates.
3. Remove the test suppression entry.
4. Delete test leads and companies (bulk Delete), then the test lists and folder.
5. Restore any edited settings to the captured exact values and reload to confirm.
6. Re-search the run token across the sidebar, lists, sequences, templates, and suppression. Report anything left with its name and id — never delete unrelated data to compensate.
7. Sign out through Settings so the MCP browser profile holds no live session, return to a neutral tab, and close the tabs this run opened.

## 9. Record a passing run in the living docs

**Only when the verdict is PASS and at least one production-observable criterion was verified in this run.** If the run failed, was blocked, or could not finish, skip this step entirely and say the docs were left untouched.

Read `.claude/commands/change-docs.md` and follow it exactly, passing a note like:

`Production verification of M5 passed on <date> against <production URL> at origin/main <sha>; criteria <n,n> verified with <evidence>; criteria <n,n> deferred (<reason>). Record only what this run observed.`

Change-docs' "facts come from the repo" rule is extended for this run only: the evidence is this run's captured results. Required outcomes:

- `project_status.md`: update the milestone row and each verified criterion's evidence row with the date, the deployed URL/commit, and a one-line evidence summary; leave deferred criteria explicitly pending with the reason. Refresh the snapshot date, the last stopping point, and next actions.
- `changelog.md`: one dated entry for the verification, listing what passed and what remains deferred.
- `CLAUDE.md`: update the "Current state of the repo" line only if it is now stale. Do not add history or dates beyond what that sentence already carries.
- **Never mark a milestone Complete while any production-observable criterion is unverified.** A partial run reads "In progress (production-verified for X on DATE; Y deferred)". An inherently local criterion (for example a unit-test requirement) keeps its local evidence and does not block Complete — say that it is local-only.
- No commit, no push, no `git add`. Report which documents changed.

If change-docs finds nothing to record, say so instead of forcing an edit.

## 10. Report

Keep it short and factual:

1. **Milestone and target** — `M<n>`, production URL, assumed deployed commit, and why that milestone was selected.
2. **Criteria table** — PASS / FAIL / DEFERRED per criterion, with the deferred reason.
3. **Cleanup** — zero residue, or exactly what is left and where.
4. **Docs** — updated (which files) or untouched because the run did not pass (failed or blocked).
5. **Failures** — most severe first, each with the route, step, observed result, and evidence.
6. **Next step** — for a pass with deferrals: the concrete action that closes the remaining criteria (live send, day-8 check, database check). For a failure: fix and rerun.

Never claim a milestone is done when any criterion is deferred or failed.
