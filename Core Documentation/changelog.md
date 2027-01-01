# Changelog

> **Purpose:** Record a timeline of major additions and modifications to the project.
>
> **Scope:** Significant design, schema, infrastructure, and feature changes — not every commit. Each entry states what changed, why, and where to look. Day-level dates before the repository's first commit are derived from the spec and checklist, not from git.
>
> **Maintenance:** Append a new dated entry (newest first) for every notable change. Update existing entries only to correct facts. Routine refactors that change no behavior can be omitted.

## 2027-01-01: rename a signal from the table

- **Changed:** the pencil in the Signals table renames the signal where it stands, on every row, in place of opening a draft for editing. A draft is still edited from its own page.
- **Changed:** `PATCH /api/sequences/:id` accepts a new name after launch; every other setting stays draft-only. The app and the demo.
- **Status:** `rename-signal-2027-01-01-044736` is merged into `main`; not checked in a browser or on the deployed app, and the demo needs a redeploy.

## 2027-01-01: approved chat changes report what actually happened

- **Fixed:** after Approve, the chat lists changes in past tense and shows any that failed or partly failed as errors, instead of checking off every planned line. The app and the demo.
- **Fixed:** when one proposal moves a contact twice and an add fails, only that move is held back, so the contact is not left in two lists.
- **Also fixed:** a move that fails entirely reads as failed, and pausing a signal that no longer exists is reported as failed.
- **Where:** `lib/chat/groups.ts`. `chat-approval-results-2027-01-01-043451` is merged into `main`; not verified on the deployed app, and the demo needs a redeploy.

## 2027-01-01: the chat answers in Levyr again, on DeepSeek

- **Changed:** the Dashboard chat answers in the page with DeepSeek and no longer opens Claude. Changes still wait for Approve.
- **Removed:** the MCP server, OAuth, connectors, Settings connection section, agent activity list and their health checks. The `mcp_*` tables stay, unused. `MCP_ISSUER_URL` and `MCP_TOKEN_SIGNING_KEY` are no longer read.
- **Fixed:** approving a move whose add fails now leaves the contact in its old list, in the app and the demo.
- **Why:** Ben wants chats to stay inside Levyr. `in-app-deepseek-chat-2027-01-01-042446` is merged into `main`; not verified on the deployed app, and the demo needs a redeploy.

## 2027-01-01: overhaul and UI polish merged

- **Changed:** `ui-polish-outreach-inbox-2027-01-01-033442` is merged into `main`: the UI overhaul, Claude MCP connection, two-day health checks, outreach and inbox polish, and the review fixes below.
- **Fixed:** Add company splits typed tags on commas, and editing a company keeps an existing tag that contains a comma whole.
- **Schema:** the four `202612301*` migrations are applied to the linked project.
- **Why:** not yet verified on the deployed app or demo.

## 2027-01-01: default mailbox and two review fixes

- A new signal preselects the active mailbox whose address starts with `ben.e.kronfeld` (was `bek`). The server rejects a follow-up that waits 0 days. The demo CSV import counts its city lookups per distinct city again. Needs a deploy and a demo redeploy.

## 2027-01-01: branch review fixes

- Sending: the upload pop-up blocks the page until the file is in, so an email cannot leave without it. Reply all no longer drops the sender because of a `Reply-To`. Launch waits for preview edits to save.
- CSV import: one city lookup per distinct city, none started after 45 s (the rest stay as typed), and a 300 s route limit.
- MCP: `research_contact` now starts the same 15-minute change lock as reading replies.
- Health: an expired grant behind a working one is ignored, a safety-rule finding must survive a second read, and a warning that becomes a failure is emailed again.
- Editing: Edit panels stay open while saving; bulk actions reach only rows on screen; Template and Custom each keep their own edits; only draft signals show the pencil; company and partly saved profile edits stay on screen.
- Demo: typed Add company stores an `https://` website, and CSV import matches the app's size and city handling. File uploads stay off in the public demo on purpose, so strangers cannot store files. Needs a redeploy.

## 2027-01-01: one-line Engagement rows

- Each contact on a signal's Engagement tab is one line, centred on the avatar; the two-minute review note is gone (other waits and failures still show their reason). Shared with the demo, which needs a redeploy. Not checked in a browser.

## 2027-01-01: chat rows slide out their actions

- A saved chat's three dots now slide rename and delete into the row instead of opening a pop-out; renaming types over the name and delete takes two clicks. Shared with the demo, which needs a redeploy. Not checked in a browser.

## 2027-01-01: main nav works beside side panels

- With the Add, Edit, contact or company panel open, the main nav rail and the account pop-out stay usable; a nav link closes the panel. The rest of the page stays blocked. Shared with the demo, which needs a redeploy. Not deployed.

## 2027-01-01: landing headline

- The headline is now “Leverage the power of your network.”, and it and the buttons sit 16px higher. Not deployed.

## 2026-12-31 — Landing page

- Logo centred on the nav buttons; hero description removed; Demo and Sign in spaced twice as far apart; footer line reads “© 2026 Levyr”. Not deployed.

## 2026-12-31 — New logos

- New mark and wordmark everywhere: app, loading screen, sign-in, consent, landing page, favicon, install icons and README. Not deployed; the demo needs a redeploy.
- Later the same night: swapped in the lighter-weight wordmark (`Levyr Pivot Wordmark … (1)` files). Same height and placement; the asset is now 1094x352. Not deployed.
- Priority menu: left border on the chip's left border, right border on the Priority column's. Not deployed.
- Settings: the Connections header sits and sizes like the Usage and Health headers (no longer lifted 16px); the Claude connection is one row. Not deployed.
- Contact and company pop-ups: the name and the two lines under it start on the same left edge. Not deployed.
- Inbox: an open reply shows spaced-out To:/Cc: lines instead of the reply buttons; the thread heading reads “to:” and “from:”, set apart. Not deployed.
- Inbox: Cancel beside Send closes the reply box, brings the reply buttons back and scrolls the page back up; the draft is kept. Not deployed.
- Tags menu: its left border lies on the Tags column's, it is three quarters as wide (240px), with 12px from the search box to the tags above and below. Not deployed.
- Model menu in Settings: the names start under the first letter of the name in the box. Not deployed.
- Sequence template pop-up: the names start under the T of the Template tab; same size. Not deployed.
- New signal: Continue cannot be clicked until there is a name and at least one lead; the messages for those are gone. Not deployed.

## 2027-01-01: Outreach, composer and Inbox polish

- Composer has one bottom bar with Template/Custom, square upward pop-ups and closer Gmail parity; previews show uploaded images.
- New signal page is open and taller; menu corners follow their box; errors are plain red text; send buttons have the rocket.
- Signal deletes animate more slowly; follow-up waits are 1 to 30 days.
- Inbox messages, reply box and Reply all (now every thread member) are fixed; messages have open/condense arrows and wider margins, and Reply scrolls to the box.
- The period picker became a visible three-way switch; email subjects are 17px.
- The period fill slides; Signals column and Performance spacing adjusted; the reply Send button is narrower.
- Import CSV is now a small menu above its button inside the Add panel, not a centred pop-up.
- Not checked in a browser, deployed or production-verified. The demo shares these changes and needs a redeploy.

## 2026-12-31 — Network page: no bios, tighter tables and menus

- Removed bio generation for contacts and companies; adds no longer wait on it.
- New pop-up headers, Add/Edit spacing, edit underlines and contact spacing.
- Company sizes are eight fixed ranges.
- Table column margins, cell hover, in-place editing, optimistic saves, drag styling and “Showing x-y of z”.
- New priority and tag menus (tags can be renamed).
- Fixed the duplicate folder/list flash on add and the doubled border on focused boxes.
- Not deployed or production-verified. The demo needs a redeploy.

## 2026-12-31: chat approval and fixes

- The in-app chat (the demo's) now only prepares changes; they apply when Approve is pressed under the answer, and Cancel drops them. Claude over MCP is told to state the change and wait for a yes (an instruction, not a button). New chat clears the text box. A started chat no longer lets the page scroll below the box. Not deployed; the demo needs a redeploy.

## 2026-12-31: Inbox conversation view

- Only the newest message is open; older ones are one line (sender, date, start of the text) and open on a click.
- The conversation ends in Reply, Reply all and per-person buttons; choosing one opens the composer. Start over is gone, and the composer closes after a send. Shared with the demo, which needs a redeploy. Not deployed.

## 2026-12-31: template pages

- The list shows each template's body text (not its subject) under the name, cut off at one line. The button and new-template page say "Create template". The editor's back arrow lines up with "Template name". Shared with the demo, which needs a redeploy. Not deployed.

## 2026-12-31: bio in the profile header (built, not deployed)

- Contact and company side panels show the bio under the name, in place of job title and location (person) or website and location (company); the separate Bio section is gone. The name's capitals start at the icon's top and the bio's last baseline sits on its bottom.
- Every bio fills exactly three lines (`lib/bio/lines.ts`); stored bios were rewritten with `scripts/regenerate-bios.mjs`, the old ones saved in `scripts/local/`.
- Person avatars are rounded squares everywhere, like company logos. The owner's own photo is unchanged.
- The demo has the same, with new sample bios; it needs a redeploy.

## 2026-12-31: Intelligence page removed (built, not deployed)

- The brain icon and the `/intelligence` page are gone. The demo never had them.

## 2026-12-31: smarter, quicker table search; column sorting removed

- Contacts search: name, email, phone (by digits), company, job title, location, priority, sending status. Companies: name, website, location, industry, size, priority, tags.
- A term that is exactly a tag, priority, status, location, industry or size means only that (a tag first, a location before a name). Partial terms show every match (`lib/lists/table-search.ts`).
- Rows narrow as each letter is typed; the server search follows after 80 ms (was 400). The Priority and Size sort menus, never deployed, are gone.
- The demo has the same search; it needs a redeploy. Not deployed or verified.

## 2026-12-31: signal Performance page removed (built, not deployed)

- A signal now has two tabs, Overview and Engagement; `/sequences/[id]/performance` is gone (app and demo). The Signals table's Performance column keeps scheduled, sent, open rate and reply rate. The detail-only counts (opened, sent to, replied, active and total enrollments) are no longer shown anywhere.

## 2026-12-31: Fully typed adds save at once

- Add contact with LinkedIn, email, company, job title and location all typed, and Add company with website, LinkedIn, location, industry and size all typed, now save and answer immediately; the bio, logo and company card are filled in behind (app and demo). Any blank field keeps the full wait. Not deployed or verified.

## 2026-12-31: usage bar shows won.dev's own figure (built, not deployed)
- **Changed:** the bar read the app's own log, which was $0.72 short of what won.dev had charged. It now shows won.dev's spend for the key. Settings > Usage still reads the log, and the demo's bar still counts searches. See `lib/usage/month-service.ts`.

## 2026-12-31: edit side panel and chip outlines (built, not deployed)
- **Changed:** Edit contact and Edit company are the Add side panel, filled in (`components/common/edit-panel.tsx`, replacing both edit dialogs). Lists are not changed there; a contact has no Website box, as none is stored.
- **Changed:** every table chip has a static dark gray hairline border; only the fill animates on hover. A gradient logo continues across the chip (`lib/companies/chip-gradient.ts`; a straight-line fit). The demo gets both and needs a redeploy.

## 2026-12-31: spinning mark while pages load (built, not deployed)
- **Changed:** skeleton placeholders are gone. The spinning mark shows only when moving between main sections (2 to 8 seconds); pages and lists inside a section are fetched ahead and kept two minutes. The demo shares it. See `components/app-shell/page-loader.tsx` and `lib/use-prefetch-pages.ts`.

## 2026-12-31: list headings level with the logo row (built, not deployed)
- **Changed:** on Contacts and Companies, the folder and list name, search and Add button sit level with the logo and sidebar button, and the line under them runs from the side column to the screen edge. See `components/common/top-row.ts`.

## 2026-12-31: one Add button with a side panel (built, not deployed)
- **Changed:** Find and Add are one **Add contact** / **Add company** button on each page, opening a panel from the right. A name plus a website or LinkedIn URL is enough; typed values are kept and AI fills the blanks, except priority and tags (and phone numbers, which no source gives). Replaces the three add and find dialogs; see `components/common/add-panel.tsx`. The demo shares it and needs a redeploy.

## 2026-12-31: Intelligence page and nav alignment (built, not deployed)
- **Added:** a brain icon and an `/intelligence` page that says "On the Horizon.", with an empty side column. The demo has neither.
- **Changed:** side-column rows (Outreach pages, chats) sit level with the rail icons, and the rail icons sit 4px lower so the gaps are even.

## 2026-12-31: name cards in the contact and company tables (built, not deployed)
- **Changed:** Full Name and Company Name cells use the card the Company column had; hovering any card fills it with its icon's background colour. The demo shares the tables. See `components/common/editable-cell.tsx` and `chip-tint.ts`.

## 2026-12-31: Claude only (built, not deployed)
- **Removed:** ChatGPT as a connection: no connect option, sign-in callback or allowed origin. The chat box has no model menu, connect pop-up or Connected label; it shows no model name. Claude is connected, and its model chosen, in Settings > Connections; the choice goes to Claude as an undocumented `model` link parameter. Old `chatgpt_*` usage rows keep their labels. This replaces the model picker entries below. The demo is unchanged apart from shared code and needs a redeploy.

## 2026-12-31: list sidebar without three-dot menus (built, not deployed)
- **Changed:** folders and lists lost their three-dot menus and folders their arrows. Double-click (or F2) renames in place; a pencil beside the Lists title holds Color, Move list and Delete. The demo shares the panel. See `components/lists/list-panel.tsx` and `inline-rename.tsx`.

## 2026-12-31: chat name on top, model fixed per chat (built, not deployed)
- **Changed:** a started chat shows its name at the top left, in smaller text than the greeting, on the same line as the sidebar's New chat. The model stays inside the chat box in the same place and cannot be changed after the first message, including one sent to Claude or ChatGPT or one the model could not take; New chat unlocks it, and a locked chat opens no pop-up. The demo gets the name and the box layout and needs a redeploy.

## 2026-12-31: model picker slides open inside the chat box (built, not deployed)
- **Changed:** the drop-down is gone. Clicking the model raises it a row and slides the other in under it, each with Connected or Connect; picking one, clicking outside or Escape closes it. Supersedes the “pop-up” wording in earlier 2026-12-30 notes.

## 2026-12-31: photo editor removed (built, not deployed)
- **Changed:** choosing a photo saves it at once, cropped to its centre. The crop editor and **Adjust** are gone, with `GET` and `PATCH /api/profile/photo`. This replaces M25. No schema change.

## 2026-12-31: no model icons in the chat (built, not deployed)
- **Changed:** the model picker and its menu show only the model name, starting under the first letter of the cycling prompts; the menu keeps its left edge and is as wide as its contents. The connect pop-up and Settings > Profile keep their logos.

## 2026-12-31: Settings > Connections (built, not deployed)
- **Changed:** the Profile page is now Connections and shows only the connected mailboxes and AIs. Name, social links and uploads have no UI (data and APIs stay). The photo is changed from the circle at the bottom left (camera on hover; Change, Adjust and Remove in its pop-out). This replaces the Profile page described elsewhere.
- **Demo:** nothing; it has no Settings pages.

## 2026-12-30: row actions in the column titles (built, not deployed)
- **Changed:** on People and Companies the selection bar and its count are gone. While rows are selected, the first four column titles become Edit, Delete, Lists and Autofill, sliding out from the header checkbox, and the other titles are hidden (`headerActions` on `components/common/data-table.tsx`). The demo gets the same and needs a redeploy.

## 2026-12-30: M24, stable search inputs (built, not deployed)
- **Cause:** the People and Companies pages keyed the whole workspace on the search text, so each search rebuilt the box. They are now keyed by list only; selection and row state reset on a search or page change instead.
- **Changed:** the search box ignores late or trimmed echoes of its own text (`lib/lists/search-draft.ts`), waits 400 ms and clears on Escape. The Inbox signal filter is no longer disabled while loading. Escape clears the wizard list search before closing it.
- **Schema:** none. **Demo:** gets the same fix; it needs a redeploy.

## 2026-12-30: M23, one Location format (built, not deployed)
- **City-only locations (same day):** Levyr Surge 1.0 adds the state or country, including to typed and imported values. New demo route `POST /api/demo/location`.
- **Changed:** generated locations (Find contact, Find company, company build, Autofill, finder answers) are stored as `City, ST` or `City, Country` by `lib/location/format.ts`. The import no longer drops the country. Typed and CSV values are unchanged. Website matching now uses a saved location's city only.
- **Existing rows:** `scripts/normalize-locations.mjs` (dry run unless `--apply`). Applied on 2026-12-30: 12 leads and 80 companies updated.
- **Schema:** none. **Demo:** its Find contact and Find company use the same format; it needs a redeploy.

## 2026-12-30 — M25: profile photo editor (built, not deployed)
- **Changed:** choosing a photo on Settings > Profile opens an editor (round preview, drag, zoom, Reset, Save, Cancel). It saves a 512 px crop, keeps the original, and **Adjust** reopens it. PNG, JPEG or WebP up to 10 MB; GIF is no longer accepted. Photos saved earlier have no original, so they show no Adjust.
- **API:** `/api/profile/photo` and `/api/profile/photo/upload`; originals go straight to Storage on a signed URL. `PATCH /api/profile` no longer takes a photo.
- **Schema:** `20261230150000_profile_photo.sql` (two `profile` columns, private `profile-photos` bucket), applied to the linked project on 2026-12-30. The two-day storage check expects the bucket.
- **Demo:** nothing; it has no Settings pages.

## 2026-12-30: simpler AI connections (built, not deployed)
- **Changed:** the chat picker offers Claude Sonnet 5.5 (default) and ChatGPT 6.2 Sol, with logos sized to the text. Its pop-up shows Connected or Connect; the chatbox has no separate Connect button. Nothing says a model is “not set up”: an unconnected choice gets an automatic chat message advising to connect, and a failed connection says “AI connection failed.” Settings > Connections merged into Settings > Profile. The in-app chat model and `POST /api/chat` are removed, and the Dashboard chat sidebar stays, with saved chats and New chat (hand-offs are not saved). The demo has no model menu: only **DeepSeek V4.1 Flash**, which still answers in the chat.
- **Why:** Ben asked for a much simpler connector screen. DeepSeek stays for background work only, under its own name on the Usage page; the Sign in with ChatGPT replacement engine is dropped.

## 2026-12-30 — M21: two-day health checks (built, not deployed)
- **Changed:** app and demo checks every 2 days, shown on Settings > Health with **Run now**; one alert per problem; a stale alert after 50 hours. New: `POST /api/cron/healthcheck`, `GET /api/health/checks`, `POST /api/health/checks/run`, and a public booleans-only `GET /api/demo/health`. A failing check is emailed once, not every 6 hours. The 47-hour guard counts scheduled runs only, so **Run now** cannot cause a false stale alert.
- **Schema:** `20261230140000_health_checks.sql`, applied (confirmed 2027-01-01). New variable `DEMO_URL` (optional).
- **Why:** M17 watches only the background jobs. The demo needs a redeploy.
- **Where:** `lib/health/two-day/`, `lib/supabase/{health-checks,health-facts}.ts`, `lib/demo/health.ts`, `components/settings/two-day-checks.tsx`, `docs/reference/reliability.md`.

## 2026-12-30 — M19: monthly won.dev usage bar (built, not deployed)
- **Changed:** a usage bar under the name in the account pop-up; `GET /api/usage/month`; a monthly budget on Settings > Usage (set to $10) that the bar fills against, shown as a purple bar with only the percentage and no hover details (Ben, 2026-12-30; the won.dev balance is used only without a budget) (migration `20261230130000_wondev_budget.sql`, applied 2026-12-30). The demo's bar shows the visitor's searches against the monthly search limit.
- **Why:** to see won.dev cost without opening its console. won.dev exposes the balance through a free `GET /v1/account`, which resolves spec §1.7 item 7.

## 2026-12-30 — M18: MCP server and connectors (built, not deployed)
- **Changed:** Levyr serves an OAuth-protected MCP endpoint with the chatbox's tools for Claude and ChatGPT; a 15-minute lock on changes after replies are read; Settings > Connections; a model picker and Agent activity on the Dashboard (the demo shows sample choices). In-app AI calls go through `lib/ai/engine.ts`; DeepSeek stays.
- **Schema:** `20261230120000_mcp.sql`, applied to the linked project on 2026-12-30. New variables `MCP_ISSUER_URL`, `MCP_TOKEN_SIGNING_KEY`.
- **Why:** Ben's Version 1.1 decision. The demo needs a redeploy.
- **Where:** `lib/mcp/`, `app/api/{mcp,oauth,connections,agent-activity}/`, `docs/reference/mcp.md`.

## 2026-12-30 — M22: transparent nav mark, rounded favicon (not deployed)
- **Changed:** the nav icon is the transparent mark again, at 20px like the other nav icons. The favicon (`app/icon.png`, now 1024px, and `favicon.ico`) has rounded corners.
- **Why:** Ben's correction to the entry below.
- **Where:** `components/app-shell/logo.tsx`, `app/{icon.png,favicon.ico}`.

## 2026-12-30 — M22: square app icon (not deployed)
- **Changed:** the favicon, Apple touch icon, nav icon (now 28px) and 404 page use the black square icon. Added `favicon.ico` and a web manifest. The mark + wordmark lockup and the loading screen are unchanged.
- **Why:** Ben's Version 1.1 decision. Built, not deployed or verified; the demo needs a redeploy.
- **Where:** `public/levyr-app-icon{,-192,-512}.png`, `app/{icon.png,apple-icon.png,favicon.ico,manifest.ts,not-found.tsx}`, `components/app-shell/logo.tsx`, `proxy.ts` (manifest is public).

## 2026-12-30 — M20: loading screen on every full load (not deployed)
- **Changed:** the loading screen shows on every full document load of the app and demo, for at least 4 seconds and gone by 10 (including a 400 ms fade), never on in-app navigation, the landing page or `/login`. The `levyr_splash` and `levyr_opened` cookies and the demo's proxy cookie are removed.
- **Why:** Ben's Version 1.1 decision. Built, not deployed or verified; the demo needs a redeploy.
- **Checked (2026-12-30):** lint, typecheck, build and 1,992 tests in 184 files pass on HEAD plus M20 alone. On a local demo build in headless Chrome: visible about 4.5 s on full loads and 9.8 s on a page that never reports ready, not shown on in-app navigation, still mark under reduced motion. Sign-in was not exercised.
- **Where:** `app/(app)/layout.tsx`, `components/splash-screen.tsx`, `lib/splash/timing.ts` (tested); `lib/auth/splash.ts` is deleted. Reduced motion shows a still mark with the same timing; phones still see only the desktop notice.

## 2026-12-28 — UI polish, find progress, profile and logos merged
- **Changed:** `ui-polish-find-profile-logos-2026-12-28-212753` is merged into `main`: the 2026-12-28 entries below, plus a progress bar and 60-second limit on Find contact and Find company (failure, cancel and time-out drop the rocket), separate company domain and LinkedIn URL fields, a manual company Priority column, Rename and Delete in a menu on each Dashboard chat, the demo person Dimo Leaver with a **Get Your Own Version** link, and the loading screen on the first app page of a browser session.
- **Schema:** `20261228120000_company_priority.sql` and `20261228140000_inbox_hidden_threads.sql`, both applied to the linked project.
- **Why:** not yet verified on the deployed app or demo.

## 2026-12-28 — Fixed table page sizes (not deployed)
- **Changed:** removed the rows-per-page picker. Contacts, companies, the queue and the signal audience table show 25 rows; Signals shows 10. Page X of Y is left aligned. App and demo.
- **Where:** `lib/pagination.ts`, `components/common/{table-pagination,data-table}.tsx`; the page-size cookie helpers and `page-size-select.tsx` are deleted.

## 2026-12-28 — Account menu in the app (not deployed)

- The Settings gear at the bottom of the nav is now the owner's photo. Hovering or clicking it opens the demo's pop-out: name (the sign-in email until a name is saved), **Settings**, **Sign out**.
- The demo and the app share `components/app-shell/profile-popout.tsx`. The demo's menu is unchanged.

## 2026-12-28 — Logos and branch review fixes (not deployed)
- **Fixed:** Find contact gives up on a slow email lookup in time to save the contact; a cancelled or timed-out find starts no new paid request and removes the company it had added, unless a list, tag or contact has since taken it up, and a retry does not join its unfinished work; `vercel.json` turns on request cancellation for the two find routes; deleting an Inbox thread no longer hides a reply that had not synced, which returns as unread; Word uploads with no browser file type work; Find company catches duplicates that differ only in punctuation; the unreachable demo profile page is removed.
- **Logos:** checked logos for EY, KPMG and Douglas C. Lane (`lib/companies/verified-logos.ts`); a logo chosen by hand is never overwritten; a miss on a known website is retried after a day.

## 2026-12-28 — Find popups line up (not deployed)
- **Changed:** in Find contact and Find company, the loading bar sits under Company domain at its full width and Cancel and Find sit under LinkedIn URL. The rocket leaves a `#6d4aff` trail. App and demo.
- **Where:** `components/common/rocket-progress.tsx`, `components/{leads/add-lead-dialog,companies/find-company-dialog}.tsx`.

## 2026-12-28 — Profile page replaces Mailboxes (not deployed)
- **Added:** Settings opens on **Profile**: photo, name, LinkedIn, Instagram, GitHub and website links, connected mailboxes, and one drag-and-drop upload box (resumes, cover letters; PDF or Word, 10 MB). The Mailboxes page is gone. The demo has no Settings pages.
- **Schema:** `20261228130000_profile.sql` (`profile`, `profile_documents`, private `profile-documents` bucket), applied to the linked project.
- **Where:** `app/(app)/settings/page.tsx`, `components/settings/profile-*.tsx`, `lib/account/`, `lib/supabase/account.ts`, `app/api/profile/`.

## 2026-12-28 — Simpler Health page (not deployed)
- **Changed:** Health fits one screen: system (jobs and mailboxes), queue counts, and one Attention list that scrolls inside itself. Run counters, thresholds, token age and the backups note are gone; the health banner is hidden on the page itself.
- **Where:** `components/settings/health-workspace.tsx`, `components/app-shell/health-banner.tsx`.

## 2026-12-28 — Delete tags (not deployed)
- **Added:** the Custom tags cell can delete a tag (from its “…” menu or the trash button in the list), after a confirmation; it comes off every company. App and demo.
- **Where:** `components/tags/tags-cell.tsx`, `DELETE /api/tags/:id`, `lib/demo/handlers/network.ts`.

## 2026-12-28 — Company size comes from LinkedIn first (not deployed)
- **Changed:** size is read from the company’s own LinkedIn page (through search results, never fetched), before the finder’s record; other pages sharing the name are ignored. Sizes already saved are unchanged.
- **Why:** Ben: Topia showed 51-200 from the finder; its LinkedIn page says 11-50.
- **Where:** `lib/companies/{size,linkedin-size,enrich,research}.ts`.

## 2026-12-28 — Find company is back (not deployed)
- **Added:** a **Find company** button left of Add company, in the app and demo. A name plus a company domain or LinkedIn company page fills website, location, industry, size, LinkedIn, tags, logo and bio. A company already in the list is refused before anything is paid for.
- **Fixed:** a finder headquarters no longer shows a street and postcode, and a thin record asked for by LinkedIn page no longer hides the domain record’s size.
- **Where:** `lib/companies/{find,find-schema,research}.ts`, `app/api/companies/find/`, `components/companies/find-company-dialog.tsx`, `lib/finder/wondev-company.ts`.

## 2026-12-28 — Loading screen after sign-in (not deployed)
- **Added:** a black screen with the spinning lever mark covers the first page while it loads, after sign-in and on entering the demo (`components/splash-screen.tsx`).

## 2026-12-28 — Typed forms keep blanks blank (not deployed)
- **Changed:** Priority and company tags are never set automatically: not by Find, a company build or Autofill, in the app or demo. Existing values stay.
- **Changed:** Add contact saves only what was typed and now requires a company; no column, priority or company detail is researched. Bios and the company logo are still found. App and demo.
- **Fixed:** a company whose website cannot be confirmed still gets a bio.
- **Why:** Ben: only Find contact and Find company fill in what was not typed.
- **Where:** `lib/leads/manual-add.ts`, `lib/companies/ensure.ts`, `lib/demo/handlers/network.ts`.

## 2026-12-27 — won.dev replaces Generect (not deployed)
- **Changed:** person and company enrichment is won.dev, in the app and the demo. One lookup returns the verified work email, title, employer, location and LinkedIn page; an answer still `processing` is asked for again.
- **Fixed:** a lookup by company domain shows that domain’s company, never a former employer; a contact who moved is not searched for at the old one; one demo question runs at most six paid research searches.
- **Why:** Ben switched finder providers.
- **Where:** `lib/finder/wondev*.ts`, `lib/companies/domain-company.ts`, `lib/leads/employer-email.ts`; env `WONDEV_API_KEY`; migration `20261227120000_api_usage_wondev.sql` (applied).

## 2026-12-27 — Accurate API usage, app and demo (not deployed)
- **Changed:** the demo’s Usage page shows the visitor’s real DeepSeek, Tavily and won.dev costs, starting at $0.00 of $1.00; the sample figures are gone. All three now count against the $1 (before, only DeepSeek did, and a Find contact was a flat $0.01). The demo store needs `supabase-demo/usage.sql` run once.
- **Fixed:** the app’s Usage page called every won.dev request that returned data an “email found”; a stored won.dev answer given again is recorded as free.

## 2026-12-27 — Chat can draft when there are no replies (not deployed)
- **Fixed:** asked to draft a follow-up, the chat checked for replies, found none, and then refused to save the draft. The reply guard now blocks changes only once a reply was actually read. App and demo.
- **Fixed:** a reply draft could never be saved: asked to save it, the chat read the reply again and was blocked again. It now saves first.
- **Fixed:** Find contact now says when it found nothing, in place of saving a blank contact silently (app and demo); the demo uses the app's own LinkedIn profile search, which finds pages its old query missed.
- **Fixed:** finds came back half blank. The finder can take over 80 seconds and was abandoned at 45 (now 150); a homepage slogan could become the company name; a headline could become the job title; a blank title, city or profile link is now searched for again, and a company saved with blanks is researched again. App and demo.
- **Fixed (review before merge):** slow finder lookups could outlast the route and lose the contact; one deadline now covers each add and autofill, autofill takes 3 rows a request, removed company tags stay removed, and a demo email summary is bought once.

## 2026-12-27 — Fuller, faster contact and company search (not deployed)

- The email is looked up first; names with titles, middle names or credentials are sent correctly; a "not found" is no longer cached.
- Company size, headquarters, industry and LinkedIn page come from Generect's company record for the exact domain, beside the web read.
- A LinkedIn contact's email is found by name and domain, safest domain first (the person's proven domain, the saved website, the employer's LinkedIn page, a website search); the profile link is no longer sent to the finder.
- Independent lookups run side by side. Demo included; needs a redeploy.

## 2026-12-27 — Demo does what the app does (not deployed)
- **Fixed:** the demo's timeline showed the first words of each subject, so follow-ups repeated one line. The demo chat could not draft emails or change anything. In the app, `tag_companies` could not work because company search returned no ids.
- **Changed:** the demo chat has the app's own tools: lists, moving and prioritising contacts, tags, drafts, pausing a signal and web research. It still cannot send. Sample emails have written 4–7 word summaries; a visitor's own emails are summarised by the model from their credit. A demo question now holds $0.138 (6 steps).
- **Persona:** the demo's owner is now Alex, a Lehigh University student, with no last name (greeting, mailboxes, signature, drafts).
- **Where:** `lib/demo/{chat-service,chat-actions,email-summaries,summary-service}.ts`, `lib/demo/handlers/chat-ops.ts`, `app/api/demo/summary/`, `lib/chat/{actions,prompts}.ts`.

## 2026-12-26 — Emails and details found again (not deployed)
- **Fixed:** most adds came back without an email: the finder refuses LinkedIn URL lookups on this plan, accented names were rejected, and an extra employment check blocked the lookup. A marketing tagline could be taken as the company name, and an unreadable LinkedIn page returned nothing.
- **Changed:** the demo looks up verified emails with `DEMO_GENERECT_API_KEY`.
- **Where:** `lib/finder/generect.ts`, `lib/leads/`, `lib/companies/`, `lib/demo/finder.ts`.

## 2026-12-26 — Add contact gaps and demo limits (merged, not deployed)
- **Changed:** loading states say one fixed word. The demo allows 150 web searches per visitor and 750 a month in total (were 50 and 500). Add contact looks up an email only when search results show the person works at that company, and not at all for placeholder employers.
- **Fixed:** Add contact now says when a found email belongs to another contact; one failed research step no longer loses the other fields, the bio or the logo; the current employer's address is preferred over an old one; more mail providers count as personal. The demo charges for a bio only when the model runs, reports a used-up limit instead of "unavailable", and no longer errors on a contact deleted mid-save.
- **Where:** `lib/leads/`, `lib/companies/ensure.ts`, `lib/bio/service.ts`, `lib/demo/`, `app/api/demo/`, `components/common/`.

## 2026-12-26 — Companies built before they appear (merged, not deployed)
- **Changed:** adding a contact now builds their company (website, location, industry, size, LinkedIn, tags, logo) before the contact is saved, so no card or popup shows half built. Add contact reads a blank company from a work email. Add company saves only what was typed and finds the logo and bio.
- **Demo:** companies are looked up for real through `POST /api/demo/company`, in place of sample values. CSV import is unchanged.
- **Fixed:** Find contact failed on the local demo, which now runs without a demo database (development only; counts in memory, `lib/demo/local-store.ts`) and reads `DEMO_TAVILY_API_KEY` from `.env`. LinkedIn pages listed under several addresses no longer blank the link and size. A well-known company a search misses gets a proposed domain, accepted only if it spells the name and the site loads.
- **Bios and completeness:** a new contact and company get a bio before they appear; contacts also get a priority from the job title, Add contact researches its blanks from a typed LinkedIn profile or a confirmed company domain, and company research takes a second pass for gaps. The demo gets an email only when the web states one that spells the name at the company domain (`/api/demo/bio`).
- **Review fixes:** an email is never looked up at a suggested website, the finder is skipped when the email is already typed, common ISP addresses no longer name an employer, and every visitor-driven company fetch on the demo is metered.
- **Landing and dashboard:** the hero gained an ASCII wave and a nav bar that splits on scroll (`components/landing/`), and the dashboard an entrance that plays once per session (`components/dashboard/intro.ts`).
- **Wording:** loading states say a playful word (`components/common/loading-word.tsx`).
- **Where:** `lib/companies/ensure.ts`, `app/api/{leads,companies}/manual`, `app/api/leads`, `lib/demo/company-service.ts`, `components/leads/lead-columns.tsx`.

## 2026-12-26 — Real Find contact on the demo (merged, not deployed)
- **Fixed:** the demo's Find contact filled in sample details. It now searches the web, limited to 50 credits per visitor and 500 in total per month. A find that never reaches the model gets its AI credit back, and a later failed step keeps what was found.
- **Needs:** `DEMO_TAVILY_API_KEY` and `supabase-demo/search-credits.sql`. **Where:** `lib/demo/`, `app/api/demo/find`, `lib/providers/tavily.ts`, `proxy.ts`.

## 2026-12-26 — Find company removed
- **Removed:** the **Find company** button, its dialog, and `POST /api/companies`; **Add company** is the only way to add one (app and demo). **Find contact** is unchanged.
- **Where:** `components/companies/`, `app/api/companies/`, `lib/companies/`, `lib/demo/`.

## 2026-12-26 — Version 1 work merged to `main`
- **Changed:** `post-m7-features-2026-12-23-190150` is merged (`bbc2e2d`); production verification is still open.
- **Fixed:** a phone number with a non-US country code is rejected instead of being reshaped into a different US number.
- **Where:** `lib/leads/format-input.ts`, `lib/leads/schema.ts`.

## 2026-12-26 — Review fixes: bounce block, opt-out links, LinkedIn links, logos
- **Fixed:** a bounced address stays blocked after its signal is deleted (`bounced_addresses`, migration `20261226190000`); old `/u/...` links show a static page instead of the sign-in screen (nothing is recorded); accented LinkedIn profile links are accepted, an unchanged link no longer blocks editing a contact, and CSV import drops a bad link instead of the row; a company logo is kept when website search is not configured or the logo was chosen by hand.
- **Note:** the migration is applied to the linked project.
- **Where:** `lib/supabase/`, `lib/recovery/`, `app/u/`, `proxy.ts`, `lib/import/`, `components/leads/`, `lib/companies/`.

## 2026-12-26 — Health page removed from the demo
- **Changed:** the public demo has no Health page, link or banner; the real app is unchanged.
- **Where:** `proxy.ts`, `components/app-shell/`, `app/(app)/`, `lib/demo/`.

## 2026-12-26 — Layout pass on the signed-in app
- **Changed:** Contacts and Companies loading placeholders match the loaded pages; signal detail has its back arrow beside the title; the mailbox button shortens to “Connect” on phones; slim dark scrollbars; long error text wraps.
- **Where:** `app/(app)/leads/`, `components/{sequences,settings,common}/`, `app/globals.css`.

## 2026-12-26 — M17 reliability and a full bug check (not deployed)
- **Added:** tick/poll heartbeats, Settings → Health and a warning banner (demo included), invariant checks, email alerts, Gmail-checked recovery actions, fault-injection tests, and the reliability runbook.
- **Fixed (sending and replies):** later and preflight-detected replies are recorded; a reply ends the lead's other active sequence; preflight checks every thread and holds the send when one cannot be read; the expired-cursor sweep covers 60 days; delay notices are not bounces; looser reply matching can no longer stop the wrong contact; in-flight sends count against the daily cap; a reply or bounce is no longer overwritten by `stopped`; long subjects fold.
- **Fixed (security):** the Gmail OAuth callback requires the owner; the chatbox changes nothing in a message where it has read replies; website and logo fetches refuse private addresses on every hop; spike routes check the owner.
- **Fixed (app):** manual row order in a list survives a reload; table edits survive background refreshes; the Add contact dialog no longer sticks; list move and rename are atomic; day start is correct where DST skips midnight.
- **Migrations:** `20261226160000`, `20261226170000`, `20261226180000`, applied to the linked project on 2026-12-26.
- **Where:** `lib/{health,recovery,engine,poll,spike,gmail,companies,supabase}`, `app/api/health`, `components/settings`.

## 2026-12-26 — Layout consistency pass
- **Changed:** Usage, template editor and greeting headers line up with other pages; back arrows sit on the content edge; template rows align with table cells and hide the date on phones; suggested questions and weekday boxes wrap evenly on phones; the Add dialog's footer and select match the rest. App and demo share these.
- **Where:** `components/{settings,templates,dashboard,common,sequences,demo}/`, dashboard page and loading skeletons.

## 2026-12-26 — Chat box and sidebar polish (not deployed)
- **Changed:** the cycling placeholder alternates a request and a question, both before a chat and in its three follow-ups; saved chat names run to the sidebar's right margin, shortening only for the delete icon on hover.
- **Fixed:** a scrollbar no longer flashes beside the suggested questions as they load. The demo gets the same.
- **Where:** `components/dashboard/{chatbox,chat-list}.tsx`, `lib/chat/suggestions.ts`.

## 2026-12-26 — Company LinkedIn; Autofill covers all fields but phone (not deployed)
- **Added:** company LinkedIn page link (table, forms, popup, CSV, research, demo). Autofill now also sets contact priority (local rule from job title), company tags (existing tags only, when a source states them) and queues missing bios.
- **Needs:** migration `20261226150000_company_linkedin_url.sql`, applied 2026-12-26. **Where:** `components/{companies,common,profile}`, `lib/{autofill,companies,supabase,demo}`.

## 2026-12-26 — Larger email text in the app
- **Changed:** the email editor and previews show 14px instead of 13px. Outgoing mail is unchanged and still carries no font size. The demo gets the same.
- **Where:** `components/templates/template-composer.tsx`, `components/common/email-body.tsx`.

## 2026-12-26 — Blank lines in saved email bodies
- **Fixed:** the composer saves a blank line as `<div><br></div>` rather than an empty `<div>`, which has no height when shown or sent unformatted.
- **Where:** `lib/email/gmail.ts`, `components/templates/template-composer.tsx`.

## 2026-12-26 — No leading spaces in any contact or company box (not deployed)
- **Fixed:** email and LinkedIn boxes are now text inputs, since the browser kept leading spaces on screen in email and url inputs; the company tag box follows the same rule.
- **Where:** `components/{common,leads,tags}`.

## 2026-12-26 — Bold in the email editor
- **Fixed:** bold did not show in the composer: the app's body weight of 300 made `bolder` resolve to Arial's regular face. Editor lists and quotes now use Gmail's indents. The demo gets the same.
- **Where:** `components/templates/template-composer.tsx`, `components/common/email-body.tsx`.

## 2026-12-26 — Launch button rocket blast-off
- **Changed:** on a successful launch the rocket rumbles, blasts out of its own slot and returns to the same spot; the button keeps one width so nothing shifts. No animation under reduced motion. The demo gets the same.
- **Where:** `app/globals.css`, `components/sequences/wizard/settings-stage.tsx`.

## 2026-12-26 — Company industry (not deployed)
- **Added:** Industry on the Companies table (between Location and Size), in Add and Edit company, the company popup, CSV import and the demo. Find company, the records made for people's companies, autofill and a blank Add company research it. No backfill was run.
- **Needs:** migration `20261226140000_company_industry.sql`, applied 2026-12-26. **Where:** `components/{companies,profile}`, `lib/{companies,autofill,supabase,demo}`.

## 2026-12-26 — Popup headers (not deployed)
- **Changed:** person and company popup avatars are as tall as the text beside them; priority sits before sending status; the company website is under its name. Sending status and Bio generated left the details.
- **Where:** `components/{common/contact-profile-dialog,profile}`.

## 2026-12-26 — Contact field order and locked formatting (not deployed)
- **Changed:** contact fields run name, email, phone, company, job title, location, LinkedIn, priority. Fields cannot start with a space; phone is shaped as (123) 456-7890; LinkedIn must be a profile link; a website needs a domain ending. CSV rows that break these now fail.
- **Where:** `lib/leads/{schema,format-input}.ts`, `lib/companies/schema.ts`, `components/{common,leads,companies,profile}`.

## 2026-12-26 — Find and Add buttons; boxed CSV upload (not deployed)
- **Changed:** Add lead/Add company are now Find contact/Find company; new hand-filled Add contact/Add company with Import CSV at the bottom; the header Import CSV button is gone; the CSV popup has a drop box and imports phone numbers. Demo included.
- **Where:** `components/{common,leads,companies,import}`, `app/api/{leads,companies}/manual`, `lib/{leads,companies,import,demo}`.

## 2026-12-26 — Contact phone number (not deployed)
- **Added:** a hand-typed Phone Number on the People table (before LinkedIn), in Edit lead and in the person popup, whose left column is slightly tighter. Demo fixtures carry fictional numbers.
- **Migration:** `20261226130000_lead_phone.sql`, applied 2026-12-26. **Where:** `components/{leads,profile}`, `lib/{leads,supabase,demo}`.

## 2026-12-26 — Gmail's Message-ID is stored; interrupted sends are found (not deployed)
- **Fixed:** Gmail replaces the `Message-ID` Levyr sets, so searching for it never found a sent email, and follow-ups referenced an id the recipient did not have. After a send Gmail's own id is read and stored; an interrupted send is found in Sent by recipient, subject, and time. Nothing is ever resent on a failed lookup. Rows sent earlier keep the old id.
- **Where:** `lib/gmail/sent.ts`, `lib/engine/{send,reconcile}.ts`, `lib/inbox/reply-service.ts`, `lib/supabase/{messages,inbox}.ts`.

## 2026-12-26 — Checked against a real Gmail message (not deployed)
- **Changed:** a new email's header order matches one sent from Gmail; the sender-name lookup reads 50 recent sent messages and no longer remembers a miss.
- **Where:** `lib/gmail/{mime,client}.ts`.

## 2026-12-26 — Chat box safeguards
- **Changed:** the chat answers only about saved data, keeps to professional information and declines harmful requests; the plainest cases are refused before any model call; emails, phone numbers and street addresses are removed from contact web research. The `create_company` chat tool was removed, since it searched the web for an unsaved company. The demo gets the same limits.
- **Where:** `lib/chat/{safety,prompts,service,tools,actions}.ts`, `lib/demo/chat-service.ts`.

## 2026-12-26 — Lead goal removed (not deployed)
- **Removed:** the Goal field from Add lead, Edit lead, the person popup, the chatbox tools and the demo. The `leads.goal` column and its values remain, unused.
- **Why:** a shorter popup left column. **Where:** `components/{leads,profile}`, `lib/{leads,chat,demo,supabase}`.

## Format

```
## YYYY-MM-DD — Short title
- **Added/Changed/Removed/Fixed:** what changed
- **Why:** the reason, when not obvious
- **Where:** files, tables, endpoints, or spec sections
```

---

## 2026-12-26 — Outgoing mail formatted like Gmail web (not deployed)
- **Changed:** the Arial 14px wrapper is gone. Messages are `<div dir="ltr">` with one `<div>` per line, Gmail's signature and quote blocks, Gmail-style plain text, quoted-printable or unencoded parts, Gmail's header order, boundary, and local-time `Date`, and the display name in `From`. Follow-ups and Inbox replies quote the previous message; follow-up subjects start `Re:`. The composer and previews use Gmail's face and line spacing. Older `<p>` templates keep their blank lines.
- **Why:** formatting that differs from Gmail marks a message as software-sent.
- **Not verified:** no message has been sent or compared with a "Show original" from the owner's mailbox.
- **Where:** `lib/email/`, `lib/engine/{send,render,signature}.ts`, `lib/gmail/{mime,client}.ts`, `lib/inbox/reply-service.ts`, `components/templates/template-composer.tsx`, [`docs/reference/gmail-format.md`](docs/reference/gmail-format.md). No migration.

## 2026-12-26 — Inbox: Reply, Reply all, or one person (not deployed)
- **Added:** when more than one other person is on a conversation, the composer offers Reply, Reply all, and each person alone, lists the exact To and Cc before sending, and each thread message shows its recipients. The server resolves the choice against the live thread and refuses if the recipients changed since they were shown. The demo gets the same, with an assistant on its newest reply.
- **Why:** a contact's assistant was added to a thread and there was no way to choose who to answer.
- **Where:** `lib/inbox/{recipients,reply-service,schema}.ts`, `components/inbox/`, `lib/gmail/{client,mime}.ts` (Cc), `lib/demo/`. No migration.

## 2026-12-26 — No unsubscribe or suppressions; three follow-up limit (not deployed)
- **Removed:** the opt-out link and `/u/<token>` page, unsubscribe reply detection, the suppression list and its API. An “unsubscribe” reply now counts as an ordinary reply and stops the sequence.
- **Changed:** a sequence is one intro plus at most three follow-ups. Bounced addresses are blocked at audience and launch from send history. Settings has Sign out beside Connect mailbox.
- **Why:** Ben does not send mass email.
- **Where:** `lib/{engine,poll,sequences,gmail}`, settings UI, migration `20261226120000_follow_up_limit.sql` (applied to production 2026-12-26; code not yet deployed). The `suppression` and `optout_tokens` tables and `include_optout` column remain, unused.

## 2026-12-25 — Chat follow-up suggestions, spacing, punctuation
- **Changed:** once a conversation starts, the placeholder cycles three follow-ups for that chat (from the answering model call, with a local fallback); the space between a question and its answer (and between messages) doubled; chat answers carry no em dashes; “New chat” has no border. The demo gets the same.
- **Where:** `components/dashboard/{chatbox,chat-list}.tsx`, `lib/chat/{suggestions,punctuation,prompts,service,schema}.ts`, `lib/demo/`.

## 2026-12-25 — Sequences are now called Signals (not deployed)
- **Changed:** every visible “sequence” now reads “signal”, and the All sequences page is titled Signals. The demo and chatbox get the same. Web addresses, code names, and database tables keep “sequence”.
- **Where:** `app/`, `components/`, `lib/` wording only.

## 2026-12-25 — Taller sequence chart (not deployed)
- **Changed:** the All sequences chart is taller and sits further above the table. The demo gets the same.
- **Where:** `components/sequences/{trend-chart,stats-panel}.tsx`, `app/(app)/sequences/loading.tsx`.

## 2026-12-25 — Hover one bar at a time (not deployed)
- **Changed:** hovering a bar on the All sequences chart shows that bar's number and dims the others, with no background highlight. Keyboard focus still reads all three. The demo gets the same.
- **Where:** `components/sequences/trend-chart.tsx`.

## 2026-12-25 — Figures and chart tied together (not deployed)
- **Changed:** the All sequences chart adds an Opened bar (dark gray sent, light gray opened, white replied), and the figures carry the same colors. Contacts added is off the page, the figures spread across the left half, and the statistics have no box. The demo gets the same.
- **Where:** `lib/dashboard/{types,stats}.ts`, `components/sequences/{trend-chart,stats-panel}.tsx`, `app/(app)/sequences/loading.tsx`.

## 2026-12-25 — Animated trend chart and tighter figures (not deployed)
- **Changed:** the All sequences chart animates between Week, Month, and Year, its “Sent and replied” heading is gone (the key stays), and the figures sit close together on the left. The demo gets the same.
- **Where:** `components/sequences/{trend-chart,stats-panel}.tsx`, `app/(app)/sequences/loading.tsx`.

## 2026-12-25 — Sliding period toggle (not deployed)
- **Changed:** Week, Month, and Year on All sequences use the same sliding white rectangle as People and Companies. The demo gets the same.
- **Where:** `lib/use-sliding-pill.ts`, `components/dashboard/period-controls.tsx`, `components/app-shell/sub-nav.tsx`.

## 2026-12-25 — All sequences page sizes (not deployed)
- **Changed:** the All sequences table offers 5, 10, or 20 per page (default 5) and remembers that choice separately. Other tables keep 25/50/100. The demo gets the same.
- **Where:** `lib/pagination.ts`, `lib/pagination-preference-client.ts`, `components/common/`, `components/sequences/sequences-workspace.tsx`.

## 2026-12-25 — Statistics open on Week (not deployed)
- **Changed:** the All sequences statistics now open on Week instead of Month when the address names no period. The demo gets the same.
- **Where:** `app/(app)/sequences/page.tsx`, `components/demo/outreach/sequences-page.tsx`.

## 2026-12-25 — Chat box placeholders and thinking animation
- **Changed:** the chat box placeholder cycles through six suggestions, sliding bottom to top; the first suggested question reads “Find founder contacts New York”; the thinking state is “Thinking...” under one gradient, without the separate bouncing dots. The demo gets the same.
- **Where:** `components/dashboard/chatbox.tsx`, `app/globals.css`, `lib/demo/fixtures/chats.ts`.

## 2026-12-25 — Demo reframed as a student's job search (not deployed)
- **Changed:** the public demo's contacts, companies, lists, tags, goals, bios, templates, sequences, replies, and signature now tell one story: Ben Kronfeld, a Lehigh sophomore studying computer science and looking for startup internships, with contacts (all made up) at real startups. The conference list, investors, and investment firms are gone.
- **Removed:** the demo's notice box and its Reset button.
- **Added:** saved Dashboard chats in the demo, seeded with five sample conversations; new questions are kept until the page is reloaded.
- **Changed:** reloading the demo now resets it; nothing is kept in browser storage.
- **Where:** `lib/demo/fixtures/`, `lib/demo/handlers/chat.ts`, `components/demo/dashboard/`.

## 2026-12-25 — Popup email history and automatic bios (not deployed)

- **Changed:** People and Companies popups show email history on the right, and a company's contacts by company name. The manual company link and outreach totals are gone.
- **Changed:** Bios are generated automatically on add and can no longer be regenerated. `scripts/backfill-bios.mjs` fills records without one.
- **Where:** `components/profile/`, `lib/profile/`, `lib/bio/`, the add services and CSV import.

## 2026-12-25 — Saved Dashboard chats
- **Added:** A sidebar on the Dashboard listing saved chats, with new, reopen, and delete. Table `chats` and `GET /api/chats`, `GET|DELETE /api/chats/:id`.
- **Changed:** Every section sidebar is now the same width (12.6rem); Settings was wider. Reverses the spec rule that chat history is not saved, at Ben’s request.
- **Status:** Typecheck, lint, 1,686 tests, and build pass. Migration `20261225150000_chats.sql` is not applied; not browser-checked, deployed, or production-verified.
- **Where:** `components/dashboard/{chatbox,chat-list}.tsx`, `components/app-shell/sub-nav.tsx`, `lib/chat/history.ts`, `lib/supabase/chats.ts`, `app/api/chats/`.

## 2026-12-25 — Rolling stat periods, one-line stats, chatbox heading
- **Changed:** the statistics periods are now Week (past 7 days), Month (past 30 days, default) and Year (this month and the 11 before), replacing calendar day/week/month; totals and chart cover the same window. The nine figures sit in one row. The chatbox has a “How can I help?” heading until a conversation starts.
- **Where:** `lib/dashboard/`, `components/sequences/{stats-panel,trend-chart}.tsx`, `components/dashboard/{chatbox,period-controls}.tsx`, `lib/chat/tools.ts`.

## 2026-12-25 — Outreach stats moved from the Dashboard to All sequences
- **Changed:** the Dashboard is now the greeting and the chatbox, centered until a conversation starts. All sequences has one statistics panel: Day/Week/Month and mailbox filter, contacts added, sent, opened, replied, open and reply rate, active sequences, scheduled, sent today, and the trend chart. It opens on Month. The public demo matches.
- **Removed:** the all-time Sent, Open rate and Reply rate totals above the table (per-sequence figures remain in the table).
- **Why:** Ben's request; the stats above the chatbox looked cluttered. This differs from spec §1.5, which puts the stats on the Dashboard.
- **Where:** `components/sequences/{stats-panel,trend-chart}.tsx`, `app/(app)/{dashboard,sequences}/`, `components/demo/`.

## 2026-12-25 — Landing page reduced to nav, hero, and footer (not deployed)

- **Removed:** every other section and the screenshots, by request.
- **Changed:** **Demo** links to `https://demo.levyr.network` by default; `NEXT_PUBLIC_DEMO_URL` overrides it.
- **Where:** `components/landing/`, `lib/landing/demo-url.ts`.

## 2026-12-25 — M14 landing page built (not deployed)

- **Changed:** The landing page describes the Version 1 features. The open-source, self-hosting, and "No dashboard" claims are gone.
- **Added:** A **Demo** link beside every sign-in link, shown only when `NEXT_PUBLIC_DEMO_URL` is set at build time, and a screenshot section using the demo's fictional data. The screenshots are static and need retaking when those screens change.
- **Status:** Lint, typecheck, 1,665 tests, and build pass; checked locally at desktop and phone widths.
- **Where:** `components/landing/`, `lib/landing/demo-url.ts`, `public/landing/screens/`, `app/page.tsx`, `.env.example`.

## 2026-12-25 — M13 public demo built (not deployed)

- **Added:** `DEMO_MODE` build of the app with fictional data kept in the browser, simulated sending, $1 of AI credit per visitor under a global cap, and a read-only chat.
- **Why:** friends and recruiters can try Levyr without any path to real data, mailboxes, or secrets.
- **Status:** Typecheck, lint, 1,665 tests, and a demo-mode build pass; pages and actions checked locally. The demo store SQL has not been run, so credit and chat are untested.
- **Where:** `lib/demo/`, `components/demo/`, `app/demo/`, `app/api/demo/`, `proxy.ts`, `supabase-demo/`, `scripts/demo/`, `docs/reference/demo-site.md`.

## 2026-12-25 — M16 company links and larger profile popups built (migration not applied)

- **Added:** A person can be linked to a company record; the company popup lists linked people. A name match is suggested and linked only on a click. The People and Companies popups are larger and show lists, record details, and outreach history.
- **Unchanged:** The free-text `leads.company` is never written by linking.
- **Status:** Typecheck, lint, and 1,665 tests pass. Migration not applied; not browser-checked, deployed, or production-verified.
- **Where:** `supabase/migrations/20261225140000_lead_company_link.sql`, `lib/profile/`, `lib/supabase/profile.ts`, `app/api/{leads,companies}/[id]/`, `app/api/companies/options/`, `components/profile/`, spec §1.6 M16.

## 2026-12-25 — Chatbox lead finder removed
- **Removed:** finding and adding new leads from the chat (`find_leads`, `propose_leads`, the Confirm card).
- **Changed:** requests for people are answered from saved contacts only. The one web search, `research_contact`, takes a saved contact's id and builds the query from that record.

## 2026-12-25 — M15 agentic chatbox, merged into the Dashboard chat
- **Changed:** The Dashboard chat now acts as well as answers: creates lists, adds or moves contacts, sets priority or goal, tags and adds companies, saves email drafts as templates, pauses a sequence, and searches the web for new leads. Proposed leads are added only on Confirm, through `POST /api/leads`. It has no send, launch, resume or delete tool. Compact input with thinking and typing animations.
- **Why:** Ben's choice (2026-12-25): low-risk changes happen right away, risky ones need a click.
- **Not done from the spec:** no undo, no saved history, no command shortcut.
- **Where:** `lib/chat/actions.ts`, `components/dashboard/chatbox.tsx`. Built and tested locally; no live model run.

## 2026-12-25 — M12 Dashboard and chatbox built
- **Added:** `/dashboard`, the new post-sign-in home: today / this week / this month stats with a sent and replied trend, filterable by mailbox, and a read-only chatbox (`POST /api/chat`, DeepSeek tool calling over select-only queries). Opened, replied, and both rates describe the emails sent in the period.
- **Status:** Typecheck, lint, 1,483 tests, and build pass. Stat queries matched independent counts and every chat tool read the real database. No live chat answer (api.deepseek.com resets the connection from this machine), not browser-checked, deployed, or production-verified.
- **Where:** `app/(app)/dashboard/`, `components/dashboard/`, `lib/dashboard/`, `lib/chat/`, `lib/supabase/{dashboard,chat}.ts`, `app/api/chat/`, `generateWithTools` in `lib/ai/deepseek.ts`. No migration.

## 2026-12-25 — M11 API usage built
- **Added:** An `api_usage` ledger of every paid request (DeepSeek, Tavily, Generect, Hunter) with provider, feature, counts, and list price, and a read-only Settings > Usage page: month spend against $49, and by provider. There is no history or by-feature section; the feature is recorded in the ledger only. Tavily's 1,000 free monthly credits are subtracted when the figures are read. No prompt, name, address, or email content is stored.
- **Status:** Typecheck, lint, tests, and build pass locally. Migration applied to the linked project; not browser-checked, deployed, or production-verified.
- **Where:** `lib/usage/`, `lib/supabase/api-usage.ts`, the DeepSeek, Tavily, Generect, and Hunter adapters, `app/(app)/settings/usage/`, `components/settings/usage-workspace.tsx`, migration `20261225130000_api_usage.sql`

## 2026-12-25 — M10 Queue and sequence totals built

- **Added:** A read-only Queue page (`/sequences/queue`) listing every unsent message with why it has not sent, and totals above the All sequences table. No migration, API route, or scheduling change.
- **Status:** Lint, typecheck, 1,397 tests, and build pass. Not browser-checked, deployed, or production-verified.
- **Where:** `app/(app)/sequences/`, `components/sequences/`, `lib/sequences/queue*.ts`, `lib/supabase/{queue,sequence-stats}.ts`, `lib/engine/time-window.ts`, spec §1.6 M10.

## 2026-12-25 — M8 branding, sign-in redesign, and 12-hour sessions built

- **Added:** A session older than 12 hours must sign in again. The sign-in time is read from the access token's `amr` claim (`lib/auth/session.ts`), checked by `proxy.ts` and `getOwner()`; a missing claim counts as expired. An open tab shows a **Session ended** banner instead of redirecting, so a draft is not lost. A branded 404 page.
- **Changed:** The sign-in page is a bare centered form. The opt-out page carries the Levyr mark. The browser theme color is `#121212`. The MIME boundary prefix and fallback Message-ID domain in the app code are now `levyr` (the SQL claim function's fallback is unchanged).
- **Removed:** The landing page's school-logo marquee and its images, the unused iridescent border component, the direct `framer-motion` dependency, and unused announcement CSS.
- **Limit:** The 12-hour rule is enforced by the app, not by Postgres RLS.
- **Status:** Lint, typecheck, 1,370 tests, and build pass. Not deployed or production-verified, and the expiry has not been exercised with a real sign-in.
- **Where:** `lib/auth/`, `proxy.ts`, `app/(auth)/`, `app/not-found.tsx`, `components/app-shell/inbox-unread.tsx`, `components/landing/`, spec §1.6 M8.

## 2026-12-25 — M9 lead goal built (migration applied)

- **Added:** An optional goal on a lead (for example: intern at a company, mentor, referral): an input in the Add lead dialog, editable in the Edit lead form, and a **Goal** row on the person profile card. It is a single line of at most 200 characters; blank is stored as null. `POST /api/leads` and `PATCH /api/leads/:id` accept an optional `goal`, and orphan adoption overwrites it.
- **Scope:** The goal is not a People-table column and is not part of search, CSV import, autofill, or bio prompts. It is never sent to Tavily, DeepSeek, or Generect.
- **Status:** Built and migration `20261225120000_lead_goal.sql` applied to the linked project (2026-12-25); the feature is **not production-verified**. Next: merge and deploy, then run production verification.
- **Where:** `supabase/migrations/20261225120000_lead_goal.sql` (`leads.goal`), the lead schema, APIs, and dialogs, the contact profile card, spec §1.5, §1.6 M9, and §2.3.

## 2026-12-19 — Landing page hero refresh, school logo conveyor, and open-source date removed

- **Added:** A trusted-by section (`components/landing/sections/trusted-by/`) directly beneath the hero, labeled “Trusted by students at” at the left gutter, with a full-bleed infinite marquee of six white-on-transparent school logo images — Lehigh, Rutgers, Binghamton, Fordham, Ohio State, and Marist — stored in `public/landing/schools/` (trimmed, rendered at a shared 32px height, with a static centered fallback under `prefers-reduced-motion`).
- **Changed:** The hero headline is now “Make the most out of your network.”; the eyebrow text above it, the right-side sequence graphic, and the facts row below the buttons are gone, and the hero fills the viewport below the 65px nav. The sticky nav is full-width so the Levyr logo anchors to the far-left gutter and Sign in to the far-right.
- **Removed:** Every mention of the January 2027 open-source date/timing — the nav announcement pill, the hero’s Source fact, the stack section’s “goes public” note, the ready-to-launch heading/lede timing, and the page metadata description.
- **Why:** Ben’s landing-page refresh requests.
- **Where:** `components/landing/sections/{hero,trusted-by,announcement-and-navigation,stack,ready-to-launch}/`, `components/landing/LandingPage.tsx`, `public/landing/schools/*.png`, `app/page.tsx`. No schema, API, or dependency change. Typecheck and lint pass; not browser-verified.

## 2026-12-19 — Network sidebar opens only the current list's folder

- **Changed:** In the Network (People/Companies) list sidebar, only the folder containing the currently selected list is expanded; every other folder starts closed. Selecting a list in another folder (or an unfiled list) updates this, and folders now toggle as an accordion so at most one folder is open at a time.
- **Why:** Ben wants the sidebar to show only the active list's folder open, with the rest closed.
- **Where:** `components/lists/list-panel.tsx` (`openFolderId` state replaces `collapsedFolderIds`). No schema or API change. Typecheck and lint pass.

## 2026-12-19 — Iridescent button border removed

- **Removed:** the animated iridescent ring that appeared on hover around white buttons (`default`/`brand` variants), along with `components/ui/iridescent-border.tsx` and the `group/iridescent` classes on the button variants. Buttons render their children directly again.
- **Why:** Ben asked to remove the iridescent border from any button that has it.
- **Where:** `components/ui/button.tsx`, `components/ui/iridescent-border.tsx` (deleted), `CLAUDE.md` design guide. `components/ui/hover-border-gradient.tsx` is left in place (unused). No schema, API, or dependency change.

## 2026-12-19 — Levyr logo and favicons

- **Added:** `public/levyr-icon.png` (the white lever mark, 816×569, tight-cropped from Ben's `Levyr_Transparent.png`), `public/levyr-logo-vector.png` (mark + “Levyr” wordmark, 4910×1516, tight-cropped from Ben's `Levyr_Vector.png`), and `public/levyr-logo-vector-dark.png` (the lockup on `#121212` for the README). `app/icon.png` (512×512) and `app/apple-icon.png` (180×180) are the white lever mark on a transparent canvas.
- **Changed:** `components/app-shell/logo.tsx` renders the lockup when expanded and the standalone mark otherwise, with a `size` prop for the rendered height (defaults 20px for the mark, matching the nav icons, and 32px for the lockup). The 64px desktop left nav stays icon-only with the standalone lever mark; the mobile header, expanded mobile drawer, login card, and landing nav/footer/ready-to-launch sections use the lockup. The lockup assets were renamed to `public/levyr-logo-vector.png` / `public/levyr-logo-vector-dark.png` so the updated artwork is fetched fresh, the old caveman/Gatherer PNGs were removed, and the README shows the dark lockup.
- **Why:** Ben supplied the Levyr logo artwork (icon-only and baseline lockup) to replace the Gatherer caveman placeholders.
- **Where:** `public/levyr-*.png`, `app/{icon,apple-icon}.png`, `components/app-shell/logo.tsx`, `app/(auth)/login/page.tsx`, `components/landing/sections/{announcement-and-navigation,footer,ready-to-launch}/App.tsx`, `README.md`, `CLAUDE.md`. Typecheck, lint, 1,411 tests in 107 files, and build pass; the desktop and mobile shell and login page were checked in a local browser.

## 2026-12-19 — Platform renamed from Gatherer to Levyr

- **Changed:** All user-facing branding now reads Levyr: root metadata (`title`), the landing page metadata and copy (hero, features, how it works, principles, stack, ready-to-launch, footer, nav/footer aria labels and alt text), login copy and alt text, the `/spike` console heading and test-email copy, and app-shell aria labels. `package.json`/`package-lock.json` name is `levyr`, `supabase/config.toml` `project_id` is `Levyr`, and the README, `Core Documentation/CLAUDE.md`, spec, setup checklist, and reference docs use the Levyr name.
- **Changed:** `components/landing/repo.ts` now reads `NEXT_PUBLIC_LEVYR_REPO_URL`, falling back to the old `NEXT_PUBLIC_GATHERER_REPO_URL` name when the new one is unset.
- **Unchanged (intentionally):** Internal identifiers that existing data or sessions depend on — the `gatherer:refresh-token:v1` token-cipher AAD, `gatherer_oauth_state` and `gatherer_spike` cookies, `gatherer_spike` HMAC domain, `gatherer_page_size` cookie and `gatherer:page-size-change` event, `gatherer.local` / `gatherer-<uuid>` MIME identifiers, and the Supabase `gatherer-tick`/`gatherer-poll` cron job names — plus applied migration files. Renaming these needs coordination with stored tokens, live sessions, and the database.
- **Where:** `app/{layout,page}.tsx`, `app/(auth)/login/page.tsx`, `app/spike/*`, `components/app-shell/*`, `components/landing/**`, `components/landing/repo.ts`, `package.json`, `package-lock.json`, `supabase/config.toml`, `README.md`, `Core Documentation/**`.

## 2026-12-19 — Animated glyph background on the landing hero

- **Added:** `components/ui/backgrounds-glyph.tsx` (the `GlyphBackground` WebGL component, with `cn` pointed at `@/lib/utils`) renders behind the landing hero at a pure black background with white glyphs (`glowColor`/`shapeColor` `#ffffff`). The hero content sits above it, hero copy lets pointer events fall through to the glyph field except for the action buttons, and the sticky header background is black-tinted to blend with the hero.
- **Changed:** Installed `motion` ^15.0.3 and `@animate-ui/react` ^2.5.1.
- **Why:** Ben wants the glyph animated background on the first landing section with inverted colors: black background, white glyphs.
- **Where:** `components/ui/backgrounds-glyph.tsx`, `components/landing/sections/hero/{App.tsx,style.css}`, `components/landing/sections/announcement-and-navigation/style.css`, `package.json`. No schema or API change. Typecheck, lint, build, and 1,411 tests in 107 files pass; Playwright at 1440px and 390px confirms the canvas renders, click waves appear, and there is no overflow or console errors. Locally verified only; not deployed.

## 2026-12-19 — Public landing page at `/`

- **Added:** `app/page.tsx` now renders a static, public landing page for the open-source release instead of redirecting to `/leads`, and `proxy.ts` lets `/` through without an auth check. The page is built from server-rendered sections under `components/landing/sections/<folder>/` (`App.tsx` + `style.css`, composed by `components/landing/LandingPage.tsx`): announcement and navigation, a hero, features, how it works, sending principles, stack, the open-source call to action, and the footer (a trusted-by logo conveyor was added later the same day). Every section stylesheet is wrapped in `@scope (.<folder>-root)` with `isolation: isolate`, prefixed keyframes, and Tailwind-preflight restorations in `landing-base.css`. `components/landing/repo.ts` optionally switches the hero, call-to-action, and nav to source links when `NEXT_PUBLIC_GATHERER_REPO_URL` is set. The page uses the caveman logo, `#121212`, the white accent, and the app's Akt typeface.
- **Why:** Ben plans to open-source Gatherer next month and wants a simple public landing page.
- **Where:** `app/page.tsx`, `proxy.ts`, `components/landing/**`. No schema, API, or dependency change. Typecheck, lint, build, and 1,411 tests in 107 files pass; Playwright checks at 1440px and 390px show no horizontal overflow, working anchor offsets, no console errors, and a complete reduced-motion state. Locally verified only; not deployed.

## 2026-12-19 — Application font changed to Instrument Sans

- **Changed:** The app typeface is now Instrument Sans (Google Font) instead of Inter. `app/layout.tsx` loads Instrument Sans as a variable-weight font (weight axis 400–700) through `next/font/google` with the `--font-instrument-sans` CSS variable, and `app/globals.css` points `--font-sans` and the `body` stack at it. All landing-page stylesheets use `var(--font-instrument-sans)`, and the sandboxed email iframe's fallback stack names `'Instrument Sans'`. Existing weight utility roles map onto Instrument Sans's variable axis; its 400–700 range covers normal, medium, semibold, and bold.
- **Changed:** All type weights moved back one step (400→300, 500→400, 600→500, 700→600). `app/globals.css` overrides the Tailwind weight tokens (`font-normal` = 300, `font-medium` = 400, `font-semibold` = 500, `font-bold` = 600) and sets `body` to 300; the landing stylesheets' explicit 500/600 weights were shifted to 400/500 and heading defaults to 600. Instrument Sans ships a 400–700 variable axis, so the 300 values render at the font's 400 floor.
- **Why:** Requested design change; Instrument Sans replaces Inter as the only typeface, and the whole type scale is lighter by one step.
- **Where:** `app/layout.tsx`, `app/globals.css`, `components/landing/**/style.css`, `components/landing/landing-base.css`, `components/common/email-body.tsx`, `CLAUDE.md` design guide.

## 2026-12-12 — Non-status tags are outlined

- **Changed:** Company custom tags and the People table's Priority tag are now colored outlines — a colored border and colored text on an unfilled badge — instead of solid pastel chips with black text. Sending status and sequence completion/status badges keep their filled treatment, so tags and statuses read differently.
- **Why:** Ben wants non-status tags outlined; status pills stay filled for emphasis.
- **Where:** `lib/tags/color.ts` (`TAG_BADGE_CLASS` outline classes), `components/leads/priority-cell.tsx` (`BADGE_CLASS`), `lib/tags/color.test.ts`, `CLAUDE.md` design guide. No schema, API, or dependency change. Lint, typecheck, and 1,411 tests in 107 files pass; not browser-verified.

## 2026-12-12 — White buttons get an iridescent border

- **Added:** The shared white button variants (`default` and `brand`, which is every create/add/Save/primary action) show a 2px animated iridescent ring around all four edges **on hover only**; it is hidden at rest and fades in over 200 ms. `components/ui/iridescent-border.tsx` draws a rotating conic gradient (pink → amber → green → cyan → violet) masked to the button's border; it inherits each button's radius and size and renders inside `asChild` link buttons too. It is decorative (`aria-hidden`, `pointer-events-none`) and holds a still gradient under `prefers-reduced-motion`.
- **Added:** `components/ui/hover-border-gradient.tsx`, a standalone rounded container with an iridescent edge sweep, and `framer-motion` ^15.0.2 for both effects.
- **Why:** Ben asked for the supplied hover-border-gradient design on all white buttons with iridescent coloring.
- **Where:** `components/ui/button.tsx` (adds the ring to the two white variants and handles the `asChild` slot by cloning the child), `components/ui/iridescent-border.tsx` (new), `components/ui/hover-border-gradient.tsx` (new), `package.json`/`package-lock.json` (`framer-motion`). Typecheck, lint, 1,411 tests in 107 files, build, and a browser check of a regular brand button and an `asChild` brand link pass; production dependencies audit clean.

## 2026-12-12 — Add lead is now name plus domain or LinkedIn, fully enriched

- **Changed:** Manual lead creation is gone. **Add lead** on the People page is one dialog with a full name and one identifier — a company domain or a LinkedIn profile URL — and the server fills the remaining person columns before the single create write: email from Generect, and company, job title, location, and LinkedIn profile from LinkedIn and/or a grounded Tavily search with DeepSeek extraction (the same stack the profile bios use). Every value must be grounded in the search results that produced it; unsupported values stay blank and the email is never invented. A direct LinkedIn URL uses the exact-page import; when LinkedIn does not index the page by slug, one general search for the exact URL recovers the public snippet, and only when neither a page nor a verified email exists does the add return a 422. When the recovered page is sign-in-gated, one general search fills a missing title or city once the employer is known. A domain add uses the site's declared company name plus one grounded search, discovers the person's LinkedIn profile when it did not surface, refines from the exact profile page, and runs one location-focused search only when the city is still missing. **Add company** is now name plus website; location and size are filled by the same grounded Tavily/DeepSeek pipeline. Existing leads and companies keep their full edit forms.
- **Removed:** the manual Add lead form (create mode), the Add lead menu (**Add manually** / **Find email**), the Find email dialog, the separate Import lead dialog, `POST /api/leads/import`, the Finder search/bio/add routes, and the Finder's lookup-bio service. `LeadDialog` is edit-only; `CompanyDialog` is edit-only.
- **Fixed:** a sparse LinkedIn title ("Name - Company | LinkedIn") is read as the employer instead of becoming a job title, and a site title using a backslash separator ("Home \ Anthropic") now yields "Anthropic".
- **Where:** `lib/leads/{auto-create,add-service}.ts`, `lib/companies/add-service.ts`, `lib/import/{profile-search,linkedin-page,profile,service}.ts`, `lib/finder/{service,types,domain}.ts`, `POST /api/leads`, `POST /api/companies`, `components/leads/add-lead-dialog.tsx`, `components/companies/add-company-dialog.tsx`, `components/leads/leads-workspace.tsx`, `components/companies/companies-workspace.tsx`, `lib/companies/site-name.ts`; spec §1.5, §1.6 M2/M7, §2.4, §2.6 updated. Typecheck, lint, 1,411 tests in 107 files, and a live authenticated browser run pass (domain add, direct LinkedIn add, and company add all created the expected records; test rows were deleted afterward).
- **Why:** Ben wants adding a lead to be a single name-plus-identifier action with the rest of the record filled automatically and accurately, using the same LinkedIn/Tavily machinery as the bios.

## 2026-12-12 — Inbox dark reading pane and one row per conversation

- **Changed:** Email bodies in the Inbox and the sequence Overview step previews now render on the dark card color. The sandboxed frame uses a `#1a1a1a` page with light text, overrides authored text colors and light background blocks so messages written for a white page stay readable, and leaves images untouched. Our own messages pass the flattened `bg-brand/5` tint (`#252525`) so their frames blend into the brand-tinted card too. Sent emails themselves keep their light document styling.
- **Fixed:** The Inbox list now returns one row per Gmail thread, keeping the thread's newest reply. Replies in one conversation — including from a CC'd third party such as Daniel's assistant Anna — no longer appear as several separate entries; selecting the row opens the whole thread. The unread dot and nav badge use the same latest-reply rule, and the header now counts conversations.
- **Why:** Ben reported white email cards against the new dark theme and duplicate Inbox entries for replies within one thread.
- **Where:** `components/common/email-body.tsx` (`bodyStyles`/`OWN_MESSAGE_BACKGROUND`), `components/inbox/thread-view.tsx` (own-message frame background), `lib/supabase/inbox.ts` (`listInboxReplies` dedupes by `thread_id`; `countUnreadInboxReplies` counts conversations through it), `lib/inbox/types.ts`, `components/inbox/inbox-workspace.tsx` (conversation count label). `CLAUDE.md`, `architecture.md`, and `docs/reference/inbox-engagement.md` updated. No API shape, schema, or migration change.

## 2026-12-12 — Agentic AI moved to a dashboard text box (V2 notes)

- **Changed:** The V2 agentic capability is no longer specified as a small chatbot-style agent on each page. It is now a plain-language text box on the V1 dashboard: Ben types a request and the agent plans and acts across the app, with the dashboard as its only surface. The spec records the open action boundaries (read-only analysis, proposed drafts, record edits, launching sequences), the requirement for explicit confirmation before any action and every MVP invariant (suppression, no double-sends, nothing emailed without approval, nothing entering Leads without a click), tool access through the existing owner-gated APIs, conversation/history retention, cost controls, and failure/undo reporting. The dashboard itself is a V1 idea and is not built, so no agent surface exists.
- **Why:** Ben wants the agent on the dashboard rather than a floating per-page chat widget. Documentation only.
- **Where:** spec §1.3 and §1.7 (the V2 bullet is expanded; the V1 dashboard bullet cross-references it), `CLAUDE.md`'s non-goals sentence, `project_status.md`'s Later versions section, and `README.md`'s roadmap row. No code, schema, API, or dependency change.

## 2026-12-12 — V1 API usage and Intelligence pages documented

- **Added:** Two future V1 features were specified (documentation only, nothing built). **API usage page:** a read-only page showing DeepSeek tokens/cost, Tavily searches and credits, and Generect lookups/spend, with trailing history, the $49/month budget line, and a per-feature breakdown (Finder bio, LinkedIn import, profile bios, Autofill, writing check); it is counted around the adapters or provider usage APIs, never logs prompts or secrets, and is separate from M9's Health page and the Admin page's key/account half. **Intelligence page:** a top-level ranked roster over every lead for deciding who to warm next — combining heat, replies and opens (opens soft), last contact, sequence state, priority, bio, and research notes into segments, a per-lead panel with next-action suggestions, and a warm-up plan; advisory only, never changing eligibility, suppression, or sending, and the natural home for the lead heat score and research notes.
- **Why:** Ben wants API consumption visible and a strategic view for warming leads; both were captured as V1 ideas rather than implemented.
- **Where:** spec §1.7 (new bullets, with the Admin page cross-referenced), `CLAUDE.md`'s V1 list, `project_status.md`'s Later versions section, `README.md`'s roadmap row, and `architecture.md` (a planned V1 row, plus the nav description corrected to the fixed icon rail). No code, schema, API, or dependency change.

## 2026-12-12 — Left nav stays condensed

- **Changed:** The desktop left-nav rail is now permanently icon-only at its 64px width. Hovering or focusing it no longer widens it or reveals labels; each icon keeps its native tooltip, and the mobile drawer still shows icon + name with the full logo lockup.
- **Why:** Ben wants the nav condensed at all times instead of expanding over the page on hover/focus.
- **Where:** `components/app-shell/left-nav.tsx` (removed the hover/focus/keyboard-modality state, listeners, and width transition; the rail is always `w-16` and only the drawer variant expands), `components/app-shell/logo.tsx` (comment only), spec §1.5/§1.6, `CLAUDE.md`, and `project_status.md`. No other component, schema, or API change. Typecheck, lint, and build pass; not browser-verified.

## 2026-12-12 — Favicon recolored white

- **Changed:** The browser favicon (`app/icon.png`, 512×512) is now a white caveman glyph on transparency instead of Gatherer blue. The Apple touch icon (`app/apple-icon.png`, 180×180) is the white glyph on a `#121212` tile; its opaque white background would have hidden a white glyph.
- **Why:** Ben asked for the favicon to match the dark theme's white brand accent.
- **Where:** `app/icon.png`, `app/apple-icon.png`. No code, schema, or dependency change.

## 2026-12-12 — Import lead button removed

- **Removed:** The **Import lead** button is gone from the People page header. A pasted LinkedIn profile URL is still handled by **Add lead → Find email** through the same `POST /api/leads/import` pipeline, so no capability is lost. Deleted the now-unused `components/leads/import-lead-dialog.tsx` and `components/import/import-url-dialog.tsx`.
- **Why:** Ben deemed the separate button unnecessary now that LinkedIn lookup lives in the Add lead menu.
- **Where:** `components/leads/leads-workspace.tsx` (button, `importOpen` state, dialog render, imports). `POST /api/leads/import`, `lib/import/**`, and the prefilled Add lead handoff are unchanged. `CLAUDE.md` and `docs/reference/finder.md` updated. Lint, typecheck, and 1,407 tests in 104 files pass.
- **Superseded:** Later on 2026-12-12 the separate Import lead and Find email flows were replaced by one enriched Add lead action; see the newest entry.

## 2026-12-12 — Dark theme with a white brand accent

- **Changed:** The UI is now dark: a `#121212` page background, white text, and the Gatherer blue accent replaced with white. `app/globals.css` defines the dark tokens (`--background`, `--card`, `--muted`, `--secondary`, `--border`, `--input`, `--ring`), `color-scheme: dark` for native controls, and `--brand: #ffffff` with `--brand-hover: #d4d4d4` and `--brand-soft: #e5e5e5`. Every component's hard-coded light neutral (`bg-white`, `text-black`, `bg-gray-*`, `text-gray-*`, `border-gray-*`, `divide-gray-*`) moved to semantic tokens (`bg-background`/`bg-card`/`bg-muted`/`bg-secondary`, `text-foreground`/`text-muted-foreground`, `border-border`); error and warning banners use translucent red/amber/emerald tints with dark-mode text steps, while filled pastel status and tag chips keep black text. Brand-filled controls (primary buttons, unread badges, stage circles, Active pills) carry black text on the white fill, and paused/soft states use `brand-soft`.
- **Added:** `public/Gatherer-Caveman-Logo-White.png` — the supplied blue-on-transparent lockup recolored to a white silhouette with its alpha preserved — used by the nav logo.
- **Why:** Ben's requested visual identity: dark background, white text, and no blue or turquoise accent.
- **Where:** `app/globals.css`; most files under `components/` and `app/`; `lib/sequences/format.ts` and `lib/sequences/format.test.ts` (performance tone classes). Sent emails keep their own light document styling (`lib/email/html.ts`); the Inbox reading frame was subsequently darkened. Typecheck, lint, 1,406 tests in 104 files, and a full authenticated browser walkthrough (People, Companies, add dialog, sequences, template list/editor, sequence detail/performance/engagement, Settings, Inbox, wizard) pass; not deployed.

## 2026-12-12 — Finder moved into Add lead

- **Changed:** The standalone Finder page and its left-nav tab are gone. **Add lead** on the People page now opens a menu with **Add manually** (the existing lead form) and **Find email** (`components/leads/find-lead-dialog.tsx`). The finder dialog takes a full name plus one field for either a company domain or a LinkedIn profile URL. A domain lookup shows the cached or fresh email with its status and three-sentence bio and adds it to the list currently open with one **Add to &lt;list&gt;** click; a LinkedIn URL runs the existing import and hands the result to the prefilled Add lead form, with the typed name used only when the profile page states none.
- **Why:** Ben wants one lead-entry action on the People page instead of a separate finder screen, and wants LinkedIn lookup available beside the domain lookup.
- **Where:** Removed `app/(app)/finder/**` and `components/finder/**`; added `components/leads/find-lead-dialog.tsx` and `lib/import/result.ts` (the shared import-response parser). `components/leads/leads-workspace.tsx` (Add lead menu), `components/app-shell/{nav-config,icons,sub-nav}.tsx` (Finder nav entry removed), `lib/import/{schema,service}.ts` and `POST /api/leads/import` (optional `full_name` fallback), `lib/import/service.test.ts`. The `/api/finder/**` routes and `lib/finder/**` are unchanged. Spec §1.5, `CLAUDE.md`, `architecture.md`, and `docs/reference/finder.md` updated. No schema, migration, or dependency change. Typecheck, lint, 1,407 tests in 104 files, and build pass; the UI is not browser-verified.
- **Superseded:** Later on 2026-12-12 the Find email dialog and manual Add lead form were replaced by the single enriched Add lead action; see the newest entry.

## 2026-12-12 — Nav pages renamed to Network and Outreach

- **Changed:** The left-nav **Leads** section is now **Network** (its People and Companies sub-pages are unchanged), and the **Sequences** section is now **Outreach** (All sequences, Inbox, and Templates remain its sub-pages). The all-sequences route's browser title now reads “Outreach”.
- **Why:** Ben's naming preference for the two top-level navigation areas; the underlying routes, data model, and sequence terminology are unchanged.
- **Where:** `components/app-shell/nav-config.ts` (section labels), `app/(app)/sequences/page.tsx` (`metadata.title`), `CLAUDE.md` design guide. Routes stay `/leads` and `/sequences`; no API, schema, or migration change.

## 2026-12-03 — Post-M7 features and the M8 writing check merged to main

- **Added:** The post-M7 features and the M8 writing check merged to `main` at `3bf830f` (`post-m7-features-2026-12-02-201631`): CSV bulk import and AI table autofill, the People Location and Priority columns, drag-ordered templates with the default pinned to the first row, Engagement message previews and the two-minute review window (shortened near the window close), per-mailbox signatures, normal email formatting, quoted-reply trimming, the Inbox unread badge, Settings-timezone timestamps, and the writing check in the Templates editor and Email-content stage.
- **Fixed:** The review loop also hardened the writing guard (browser-faithful tag and attribute parsing), the CSV per-file email claim, reconcile rotation and error classification, the opt-out recipient snapshot and terminal-status handling, and lead-create adoption.
- **Why:** This is the M7 follow-on work plus M8; it stayed on the branch through the review loop until a clean cycle.
- **Where:** Merge `3bf830f`; migrations through `20261202150000_reconcile_rotation.sql` are applied to the linked project. Typecheck, lint, 1,406 tests in 104 files, and build pass. Not deployed or production-verified.

## 2026-12-02 — Review hardening: scheduling, reconciliation, and import

- **Fixed:** The review pass closed every finding on the branch. The writing guard now follows the browser tokenizer (tag names, attributes, comments, ASCII whitespace, duplicate attributes, visible tokens) and rejects href/src repoints and hidden tags. The CSV import de-duplicates emails per file before the concurrent batch, retries a duplicate when the first row fails, makes membership writes idempotent, and validates its one list once instead of per row. Reconcile leaves rows pending on transient context/access/lookup errors, rotates the recovery batch through `last_reconcile_at`, and counts attempts atomically. The actual recipient is persisted at claim time for the opt-out page; the opt-out keeps replied/bounced statuses and works during the reconciliation window. A late-due message no longer slips to the next day: scheduling leaves a three-minute lead and the claim shortens the review near the window close. Autofill transients and Inbox read cutoffs were corrected, table pages clamp, and `page_size` survives navigation.
- **Why:** These were the remaining High/Medium/Low review findings, including the two-minute review window's end-of-window edge and a CSV duplicate race that could delete an imported lead.
- **Where:** `lib/writing/guard.ts`, `lib/import/csv-service.ts`, `lib/supabase/leads.ts`, `lib/engine/reconcile.ts`, `lib/engine/time-window.ts`, `lib/engine/send.ts`, `lib/supabase/{messages,optout,inbox,companies}.ts`, `app/u/[token]/actions.ts`, migrations `20261202140000_message_review_window_end.sql` and `20261202150000_reconcile_rotation.sql` (both applied to the linked project on 2026-12-02). `CLAUDE.md`, `gatherer-project-spec.md`, and `docs/reference/{writing-check,sending-engine}.md` updated. Typecheck, lint, 1,402 tests in 104 files, and build pass.

## 2026-12-02 — New templates land below the default

- **Changed:** Creating an email template now places it directly below the first row instead of making it the new first row. The default template keeps its place and Default badge; the new template appears second and the older ones shift down. When no templates exist yet, the first one created is still the default.
- **Why:** Ben wants newer templates near the top without creating one silently changing which template is the default.
- **Where:** `lib/supabase/templates.ts` (`createTemplate` reads the current order, inserts below the first row, and renumbers the list through the existing `reorder_templates` RPC; a failed renumber removes the inserted row). No schema, API, or migration change. Typecheck, lint, and 1,370 tests in 102 files pass; not deployed or browser-verified.

## 2026-12-02 — Inbox replies hide the quoted earlier message

- **Changed:** Each reply in the Inbox thread now shows only what its sender wrote. The quoted copy of the earlier email that mail clients append underneath is cut before the message is rendered, so conversations read cleanly without repeating every previous message. The thread's own messages are unchanged; only messages after the opener are trimmed.
- **Why:** Ben wanted to read a reply without the original message reprinted beneath it (the Gmail-style "On … wrote:" block with the full quoted email).
- **Where:** `lib/inbox/quoted-reply.ts` (`stripQuotedReplyHtml`/`stripQuotedReplyText`, pure) with tests, applied in `lib/inbox/reply-service.ts` `openThread`; covered by `lib/inbox/quoted-reply.test.ts` and `lib/inbox/reply-service.test.ts`. The strip recognizes Gmail/Yahoo/Outlook wrappers, `blockquote type="cite"`, Outlook's `From:` divider, `>`-quoted text, and the "On <date> … wrote:" line; a quote-only body is kept rather than emptied. Typecheck, lint, and 1,368 tests in 102 files pass; not deployed or browser-verified.

## 2026-12-02 — Per-mailbox signatures

- **Added:** Clicking a mailbox's address in **Settings > Mailboxes** opens a **Signature** dialog with a rich text box (bold, italic, link, and image upload) and Save. The signature is stored on that mailbox and appended to every email it sends — sequence steps and Inbox replies — in both the HTML and plain-text parts, after the message and before the opt-out footer. Saving an empty editor clears it.
- **Why:** Mail sent through the Gmail API does not inherit Gmail's own signature, so every sequence step and manual reply went out without one.
- **Where:** `supabase/migrations/20261202130000_mailbox_signature.sql` (nullable `mailboxes.signature`; **applied to the linked project on 2026-12-02**), `lib/engine/signature.ts` (`appendSignatureHtml`/`signatureText`) with tests, `lib/engine/render.ts` (`signatureHtml` input), `lib/engine/send.ts` (reads `access.mailbox.signature`), `lib/inbox/reply-service.ts`, `lib/settings/schema.ts` (`mailboxUpdateSchema`), `PATCH /api/mailboxes/:id`, `lib/supabase/mailboxes.ts` (`updateMailbox`), `components/templates/template-composer.tsx` (a `minimal` toolbar and image-only uploads), and `components/settings/mailboxes-workspace.tsx` (clickable address and dialog). Typecheck, lint, and the full suite pass; not deployed or browser-verified.

## 2026-12-02 — Sent emails use normal email formatting

- **Fixed:** Sequence sends and Inbox replies now render with the same font, line height, and paragraph rhythm as a normally composed email. The composer's HTML used to go out as a bare fragment, so each client applied its own defaults: `<p>` paragraphs got browser margins a little smaller than a full blank line, spacing was uneven, and the message read cramped next to a Gmail-composed email. The send path now wraps the body in explicit document styling (Arial 14px, 1.4 line height, `#222` text) and gives paragraphs, lists, headings, blockquotes, rules, and images inline spacing, with one blank line between paragraphs. Existing inline styles win, so the opt-out footer keeps its own margin.
- **Fixed:** The plain-text alternative now keeps paragraph, list, and line breaks (and link targets and image URLs) instead of collapsing the whole body into one line.
- **Why:** Ben compared a sent Gatherer email with a reply composed in Gmail and found the line spacing and formatting off.
- **Where:** `lib/email/html.ts` (`formatEmailHtml`) and `lib/email/text.ts` (`emailHtmlToText`, now what `lib/inbox/reply-text.ts` re-exports), applied in `lib/engine/send.ts`, `lib/inbox/reply-service.ts`, and `lib/engagement/messages.ts` (so a queued step and its sent snapshot read the same). `renderEmail` still returns the bare fragment, which the wizard preview edits and compares. Tests in `lib/email/html.test.ts`, `lib/engine/render.test.ts`, and `lib/engagement/messages.test.ts`; typecheck, lint, and the full suite pass. Also added the missing `signature` field to the `/api/mailboxes` serializer, which the in-progress signature feature's `MailboxPublic` type requires.

## 2026-12-02 — Unread Inbox badge

- **Added:** The Inbox nav item shows a Gatherer-blue count circle with the number of replies the owner has not opened; the same count rides on the Sequences rail icon so it is visible from any page, and it disappears entirely at zero. Opening a conversation marks it read, and a reply that arrives later in the same thread becomes unread again. Unread rows in the reply list carry a blue dot and a semibold sender name. The badge polls a small count endpoint once a minute while the tab is visible and refetches on focus; marking a thread read applies the server's new count immediately.
- **Why:** Ben wants to be notified when new replies land in the Inbox.
- **Where:** `supabase/migrations/20261202120000_inbox_reads.sql` (additive owner-selectable read-state table `inbox_reads`; **applied to the linked project on 2026-12-02**), `lib/inbox/unread.ts` (pure unread rule) with tests, `lib/supabase/inbox.ts` (read map, mark-read upsert, unread count, `unread` on each reply), `GET /api/inbox/unread`, `POST /api/inbox/threads/:threadId/read`, `components/app-shell/inbox-unread.tsx` (provider, polling, badge), `components/app-shell/{left-nav,sub-nav}.tsx`, `components/inbox/{inbox-workspace,reply-list}.tsx`, and `lib/inbox/types.ts`. Typecheck, lint, and the full suite pass; not deployed or browser-verified.

## 2026-12-02 — Inbox and Engagement times use the Settings timezone

- **Fixed:** Every absolute time in the Inbox and the sequence Engagement tab now renders in the timezone saved in **Settings > Defaults** (`settings.timezone`, seeded `America/New_York`) instead of UTC. For example, an email sent at 11:32 AM Eastern now reads 11:32 AM, not 4:32 PM. This covers the Inbox reply list (relative label and hover date), the Inbox thread view's per-message dates, the Engagement tab's last-activity label, and each expanded outbound message's Sent/Scheduled date. Relative labels (`5m ago`, `2d ago`) are unchanged; dates older than a week and the year-boundary check also use the configured zone. An invalid stored zone falls back to UTC, and formatter instances are cached per zone.
- **Why:** Times were five hours ahead because the formatters hard-coded UTC and ignored the owner's timezone setting.
- **Where:** `lib/format/relative-time.ts` (`formatMessageDate` and `formatRelativeTime` now take the timezone; cached `Intl.DateTimeFormat` map), `lib/format/relative-time.test.ts`, `components/inbox/{reply-list,thread-view,inbox-workspace}.tsx`, `components/sequences/sequence-engagement.tsx`, `app/(app)/sequences/inbox/page.tsx`, and `app/(app)/sequences/[id]/(detail)/engagement/page.tsx` (both server pages load `getSettings()` and pass the zone down). No schema, API, or migration change; typecheck, lint, and 1,335 tests in 99 files pass. Not deployed.

## 2026-12-01 — Engagement message previews and a two-minute review window

- **Added:** Clicking a contact in a sequence's **Engagement** tab expands that row to the contact's outbound messages — the opener and **every step**, including follow-ups that are not queued yet (a follow-up row is created only after the previous step sends). Each step shows its label, status (Scheduled / Sending / Sent / Failed / Cancelled / **Upcoming**, or Cancelled for a stopped enrollment), date, subject, and full rendered body in an Inbox-style card; the panel grows naturally rather than scrolling. Sent rows show the exact stored snapshot; scheduled, sending, and upcoming rows are rendered from the step, template, and per-recipient overrides, so a subjectless follow-up shows the subject it will reply under. Replies are not shown here (the Inbox owns them). Messages load on first expand.
- **Added:** `claim_due_message()` now holds a message until it has been **due for two minutes** (`scheduled_at <= now() - interval '2 minutes'`), an automatic review window so the next email can be read in Engagement before it leaves. It is not a setting. Retries are unchanged: their `scheduled_at` is already past, so `next_attempt_at` still governs them.
- **Why:** Ben wants to check every message right before it sends, especially the opener after a launch.
- **Where:** `components/sequences/sequence-engagement.tsx` (client component, lazy per-contact fetch), `lib/engagement/{types,messages}.ts` (pure builder + tests), `lib/supabase/engagement.ts`, `app/api/sequences/[id]/engagement/route.ts` (owner-gated GET), `app/(app)/sequences/[id]/(detail)/engagement/page.tsx`, `supabase/migrations/20261201160000_message_review_delay.sql` (function replacement), and spec §2.3. **The migration was applied to the linked project on 2026-12-02.** Typecheck, lint, 1,326 tests in 98 files, and build pass; not browser-verified.

## 2026-12-01 — M8 is the writing check; reliability moves to M9

- **Changed:** Milestone numbering is corrected at Ben's direction. The writing check is an **MVP** feature and is now **M8**; the reliability/observability milestone previously numbered M8 is now **M9**. The MVP now runs M0–M9 (M0–M7, the new M8 writing check, and reliability as M9), and the writing check's later-version/V1 framing was removed from spec §1.7. Spec §1.6 now defines the M8 writing-check criteria and §2.6 describes its DeepSeek design; §2.8–§2.9 and every living doc follow the new numbering.
- **Why:** Ben specified the writing check as an MVP milestone; it had been documented as a V1 later-version item.
- **Where:** `gatherer-project-spec.md` §1.6, §1.7, §2.6, §2.8–§2.9; `CLAUDE.md`, `architecture.md`, `project_status.md`, `README.md`, `reference_docs.md`, and `docs/reference/{reliability,writing-check}.md`. Documentation only — no code, schema, or API change.

## 2026-12-01 — M8 writing check for templates and sequence steps

- **Added:** A **Check writing** assistant in the Templates editor and the sequence wizard's Email content stage. A tone picker (Formal default, Friendly, Concise) plus one DeepSeek call fixes grammar, spelling, punctuation, clarity, and AI-writing tells and returns a humanized, professional rewrite of the subject and HTML body. The rewrite is shown in a review dialog (subject, sandboxed body preview) and changes nothing until **Apply**; a missing key or provider failure shows an inline error. One click is one model call (`maxRetries: 0`, temperature 0.3), and the draft's text is never logged.
- **Guard:** The server rejects any rewrite that changes the HTML tag sequence, a link `href`, an image `src`, or a `{{attribute|fallback}}` token; adds unsafe markup; invents or drops a subject; introduces a URL, multi-digit number, or email address not already in the text; shifts visible length outside 50–200%; or exceeds the 200/20,000 limits. A rejection returns 422 with a content-free issue list.
- **Apply:** Only changed fields are written. In the wizard a changed field becomes a step override, an unchanged field stays inherited, and a rewrite equal to the template collapses back to `null`; a blank follow-up subject stays blank. Apply is disabled if the email changed after the check ran. Preview and Inbox do not show the feature.
- **Why:** Ben asked for this as an MVP grammar-and-suggestion feature for email writing in templates and sequence step content.
- **Where:** `lib/writing/{types,schema,prompts,guard,apply,service}.ts`, `lib/sequences/writing-apply.ts`, `app/api/writing/check/route.ts`, `components/writing/writing-check.tsx`, `components/templates/template-editor.tsx`, `components/sequences/wizard/content-stage.tsx`, `lib/templates/render.ts` (`scanTemplateTokens`), and `lib/api/error-copy.ts`; deep dive in [`docs/reference/writing-check.md`](docs/reference/writing-check.md). No schema, migration, or dependency change. Typecheck, lint, build, and **1,317 tests in 97 files** pass; not browser-verified or deployed.

## 2026-12-01 — Preview step's Reset button removed

- **Removed:** The **Reset to step** button from the sequence wizard's Preview stage. Per-recipient subject/body edits still autosave, and the **Edited for {name}** badge still marks an overridden email. The `DELETE /api/sequences/:id/overrides` endpoint is unchanged and still available to the API.
- **Why:** Ben found the button confusing and did not want it.
- **Where:** `components/sequences/wizard/preview-stage.tsx` — the button plus the now-unused reset state, handler, draft-touched flag, and forced-refetch branch. No schema, API, or test change; typecheck, lint, build, and the full suite pass. Not deployed.

## 2026-12-01 — People Priority column

- **Added:** The People table has a **Priority** column between LinkedIn and Sending Status. Each cell shows the lead's level as a colored badge — Low (blue), Medium (yellow), High (red) — or “—” when unset, and opens a small pop-up menu with the three levels; choosing one saves immediately through `PATCH /api/leads/:id` and the badge updates optimistically, reverting with an inline message if the save fails. Choosing the level already set clears the priority back to unset (stored as NULL). Priority is editable from the table only (not the lead dialog, CSV import, or Autofill).
- **Why:** Ben wants to rank people for outreach in the table.
- **Where:** `supabase/migrations/20261201150000_lead_priority.sql` (nullable `leads.priority` with a low/medium/high check, **applied to the linked project on 2026-12-01**), `lib/leads/{types,schema}.ts`, `lib/supabase/leads.ts` (read, create, update), `components/leads/priority-cell.tsx`, and `components/leads/lead-columns.tsx`. Typecheck, lint, build, and 1,278 tests in 92 files pass; not browser-verified.

## 2026-12-01 — Empty LinkedIn cells accept a pasted URL

- **Changed:** In the People table, an empty LinkedIn cell (shown as “—”) is now an inline editable cell: double-click it, paste a profile URL, and press Enter or click away to save through the existing `PATCH /api/leads/:id` path (bare `linkedin.com/in/…` is normalized to `https://`). A filled LinkedIn cell is still a link that opens the profile on click. `linkedin_url` joins the inline-editable lead fields.
- **Why:** Ben wants to fill a missing LinkedIn URL straight from the table instead of opening the lead dialog.
- **Where:** `components/leads/lead-columns.tsx` (`LeadInlineField` gains `linkedin_url`; the cell reuses `EditableCell` and `leadUpdateSchema` validation). No API, schema, or migration change — `leadUpdateSchema` already accepts `linkedin_url`.

## 2026-12-01 — M7 production verification (partial)

- **Verified:** M7 — Finder and LinkedIn lead import — against `https://gatherer-umber.vercel.app` (assumed `origin/main` `0d33e2f`) passed criteria 1, 3, 4, and 8: a name + domain lookup returned a `Valid` result and persisted; the identical repeat returned `cached: true` with the same lookup id and made no new bio request; Add to lists returned 201 and created the lead in a run-token test list; the three-sentence bio rendered with five grounding sources; and Import lead prefilled the Add form for a named LinkedIn profile (full name, LinkedIn URL, company, job title, and a `valid` email) with no record until Add. The first lookup returned a transient 502 `finder_failed`; the retry succeeded.
- **Deferred:** criterion 2 (hidden-status display), 5 (Tavily-unavailable degradation), 6 (the ~10-lookup Generect spot-check), and 9 (provider-failure/partial-grounding branches; the non-LinkedIn and company-URL branches showed their inline messages and wrote nothing). Criterion 7 is local-only. M7 is not Complete.
- **Why:** Complete the deployed-app evidence for the newest merged milestone without sending any email.
- **Where:** production only; no code change. Cleanup deleted the test lead and list (200/204) and signed the browser out; the run's `found_emails` cache row `b3f52eaa-765b-4ea8-a6e1-ed89ef3819f9` remains because the app has no delete path.

## 2026-12-01 — Templates order sets the default

- **Changed:** The Templates page is now drag-and-drop ordered, using the same shared pointer drag as the People/Companies tables (floating row copy, live preview order, 200 ms FLIP slide). The **first** row is the default template: it carries the only Default badge, and the sequence wizard lists templates in the same order and pre-selects that first one. Dropping a row sends the complete order to `POST /api/templates/reorder`; the service-role `reorder_templates` RPC locks the table, validates the set, and rewrites `position = 0..n-1`. A newly created template is inserted at `position = -1`, so it lands at the top and becomes the default until the next drag. The **Default template** select was removed from Settings > Defaults, along with its request field and the `getSettings` coupling on the Templates page; `settings.default_template_id` stays in the database but is unused.
- **Why:** Ben wants the template order — and therefore the sequence wizard's order and the single default — managed by dragging on the Templates page instead of a settings dropdown.
- **Where:** `components/common/use-row-reorder.ts` (the drag logic extracted from `DataTable`, now shared), `components/common/data-table.tsx`, `components/templates/templates-workspace.tsx`, `app/(app)/sequences/templates/page.tsx`, `app/api/templates/reorder/route.ts`, `lib/supabase/templates.ts`, `lib/templates/schema.ts`, `supabase/migrations/20261201140000_template_positions.sql`, and the Settings removals in `components/settings/defaults-form.tsx`, `app/(app)/settings/defaults/page.tsx`, `app/api/settings/route.ts`, `lib/settings/schema.ts`, and `lib/supabase/settings.ts`. The migration was applied to the linked project on 2026-12-01; nothing is deployed. Typecheck, lint, build, and **1,276 tests in 92 files** pass; the drag is not browser-verified.

## 2026-12-01 — Common company names resolve to the right company

- **Fixed:** Autofill and the finder cache no longer attach a namesake company's domain to a person or a company record. A candidate domain now counts only when one search result ties it to the same person (and to one of their known employers); a company's website must likewise be named in one result and, when a location is known, agree with that location. A LinkedIn profile URL is accepted only from a result that names this person and one of their known employers. A one-word company name ("Sway", "Blue", "Tiger") with no location cannot be disambiguated, so its website stays "Not found" rather than taking another company's site. Finder lookups that carry a LinkedIn profile URL skip the name+domain cache and do not write to it, because a cached row for a common name can belong to a namesake at a different company.
- **Why:** Ben imported Adam Goldstein, founder of Sway, into a world with several unrelated companies called Sway; the company domain must come from the founder's own profile and evidence, never from a shared name alone.
- **Where:** `lib/autofill/{prompts,service}.ts`, `lib/finder/service.ts`, `lib/import/extract.ts` (prompt rule), and their tests. No schema or migration change.

## 2026-12-01 — Location comes from LinkedIn

- **Fixed:** Import lead and table Autofill now use the contact's LinkedIn profile location. The importer reads the profile's own `Location:` line (`"City, Region, Country"` becomes `"City, Region"`; a metro area is kept as written), lets the grounded model refine it, and only runs one general Tavily web search as a backup when the profile states none. Autofill checks the lead's LinkedIn profile first when Location is empty, prefers that value over the general search, and skips the general search entirely when Location is the only missing field; the general search remains the backup. Previously Import lead did not prefill location at all and Autofill only used general web results, so locations were often "Not found".
- **Why:** Ben reported that location did not work from LinkedIn in either flow; the profile itself is the best source and states it almost every time.
- **Where:** `lib/leads/location-service.ts` (new), `lib/import/linkedin-page.ts` (new shared exact-page search), `lib/import/{extract,profile,service,types}.ts`, `lib/autofill/service.ts`, `components/leads/{import-lead-dialog,lead-dialog}.tsx`. No schema or migration change. Typecheck, lint, **1,269 tests in 95 files**, and build pass; not browser-verified against the live app.

## 2026-12-01 — People Location column

- **Added:** A **Location** column after **Job Title** on the People table, holding the person's current work or living city and state (for example "Boston, MA") for in-person networking. The value is a nullable `leads.location` (migration `20261201120000`, additive) and is editable inline, in the Add/Edit lead dialog, and shown on the profile card; it is searchable and accepted by CSV import (headers `location`, `city`, `city state`, `address`, `based in`). **Autofill** now fills an empty Location using the same one-search, grounded DeepSeek extraction as the other lead fields; a value is accepted only when its words appear in the search results, and a populated field is never overwritten. The instruction asks for City, State and prefers the work location when the results state both.
- **Why:** Ben wanted to see where contacts are so he can plan in-person networking and coffee chats.
- **Where:** `supabase/migrations/20261201120000_lead_location.sql` (additive; applied to the linked project 2026-12-01), `lib/leads/{schema,types}.ts`, `lib/supabase/leads.ts`, `lib/lists/search.ts`, `lib/autofill/{types,schema,prompts,service}.ts`, `lib/import/{csv,csv-service}.ts`, `components/leads/{lead-columns,lead-dialog,leads-workspace}.tsx`. Typecheck and lint pass and the touched test files pass; not browser-verified.

## 2026-12-01 — Deleting a lead wipes it unless it was already emailed

- **Changed:** `guard_lead_delete` (BEFORE DELETE on `leads`) now refuses a delete only while a sequence that has not completed has a message for the lead in `sending` or `sent`. A draft or active sequence whose audience merely includes the lead no longer blocks the delete: the trigger first locks the lead's messages, deletes its uncontacted enrollments in non-completed sequences (cascading their scheduled messages), removes its id from their `audience_lead_ids`, and marks any of those sequences completed once none of its enrollments is active. Completed sequences keep their history with `lead_id` cleared. The blocked-delete copy now says the lead has already been emailed in a sequence that is still running.
- **Fixed:** Re-adding the address of a lead that was removed from every list (or whose list was deleted) no longer fails with "A lead with this email already exists." `createLead` adopts such an orphan — one with no list membership and no enrollment — overwriting its details, resetting `created_at`, and attaching the requested lists, so the contact starts over. A lead still in any list or with any enrollment keeps the duplicate error.
- **Why:** Ben reported that a deleted lead stayed in the system and blocked a fresh add; an uncontacted lead should be fully removed, while a contacted one may stay protected.
- **Where:** `lib/supabase/leads.ts` (`adoptOrphanLead`, `createLead`, the `deleteLead` comments), `supabase/migrations/20261201130000_lead_delete_contact_only.sql` (applied to the linked project 2026-12-01), and the blocked-delete copy in `app/api/leads/[id]/route.ts`, `lib/api/error-copy.ts`, and `components/leads/leads-workspace.tsx`. Nothing is deployed. Typecheck, lint, and **1,250 tests in 92 files** pass.

## 2026-11-25 — Frozen checkbox and name columns

- **Added:** The shared `DataTable` takes an optional `frozenColumn`; the People and Companies tables pass their name column (`full_name`, `name`), so the leading checkbox column and the name column stay pinned to the left edge while the table scrolls sideways. Frozen header and body cells stay aligned, keep an opaque background (white, with the row's hover tint), and each carries its own box-shadow hairline on its trailing edge — collapsed table borders are painted at the grid position and do not travel with sticky cells, so without this the checkbox/name separator vanished once the table was scrolled. Both separators now stay visible at every scroll position.
- **Why:** Ben wanted the selecting and identifying columns visible during horizontal scrolling.
- **Where:** `components/common/data-table.tsx`, `components/leads/leads-workspace.tsx`, `components/companies/companies-workspace.tsx`. No schema, API, or data change. Typecheck, lint, **1,249 tests in 92 files**, and `npm run build` pass; the sticky behavior and both hairlines were checked in Chromium against the built stylesheet (pixel-scanned at rest and scrolled), not in the authenticated app.

## 2026-11-25 — Title-cased table headers

- **Changed:** Every table column header in the app is Title Case: **Full Name**, **Job Title**, **Sending Status**, **Company Name**, **Custom Tags**, **Daily Cap**, **Token Age**, and the CSV import preview's field headers (which render `columnLabel(field.label)` so the mapping form labels and the file's own header names are untouched). Single-word and already-correct headers (Email, Company, LinkedIn, Website, Name, Status, Reason, …) are unchanged.
- **Why:** Ben asked that every word's first letter be capitalized in all column titles.
- **Where:** `components/leads/lead-columns.tsx`, `components/companies/company-columns.tsx`, `components/sequences/wizard/audience-columns.tsx`, `components/settings/mailboxes-workspace.tsx`, `components/import/csv-import-dialog.tsx`. No schema or API change; no test asserted the old labels. Typecheck, lint, tests, and build pass; not browser-verified.

## 2026-11-25 — New V1 idea: an Admin page in Settings

- **Added:** A **V1 — Admin page (Settings)** item in spec §1.7. It records Ben's request for one page that answers "what is this costing me and what is configured": every paid service (DeepSeek, Tavily, the finder vendor, Supabase, Vercel, the Google Workspace mailbox) with its plan, month-to-date spend or usage, and a link to that provider's billing page; plus the configured API keys and connections (presence and last-checked state only, never the secret value), a one-call test per provider, both Gmail mailboxes with token age, `TOKEN_ENCRYPTION_KEY` presence, and the owner/admin account. Its open questions — where spend numbers come from (provider usage APIs, a monthly hand entry, or estimates from counters the app already keeps such as Finder lookups, Tavily searches, DeepSeek calls, and emails sent), whether to store a monthly history table or read live, a $49 budget bar, whether keys can be changed from the page, and whether it is a Settings tab or a standalone page — are written there. Read-only reporting plus provider test calls; separate from M8's Health page.
- **Why:** Ben asked for a new later-version milestone covering in-app billing/spend visibility for his API tools, the admin account, and the DeepSeek/Tavily and other API connections.
- **Where:** spec §1.7, `project_status.md` ("Later versions"), and `CLAUDE.md`'s current-state note. Docs only; no code, schema, API, or test change, and nothing is built.

## 2026-11-25 — Finder adds the company's real name

- **Fixed:** Adding a Finder result to a list stores the company's actual name instead of the searched domain. `fetchCompanyName` makes one bounded fetch of the domain's homepage (3 s timeout, `isSafeLogoSiteUrl` guard) and `extractSiteName` reads the name the page declares: `og:site_name`, then `application-name` / `apple-mobile-web-app-title`, then the title's brand segment, preferring the segment the domain itself contains — so `getatano.com` with the title "Atano" becomes **Atano**, not `getatano.com`. Placeholder and bot-check titles ("Just a moment...", "Home", "404 Not Found") and a title that merely repeats the domain yield nothing.
- **Changed:** When the name cannot be read, the lead's company stays empty rather than repeating the domain. The bounded homepage fetch is now shared from `lib/companies/site-page.ts`; `logo-service.ts` uses it with no behavior change.
- **Why:** Ben reported that a Finder add for Jake Zabaida at getatano.com recorded the company as `getatano.com` rather than Atano.
- **Where:** `lib/companies/site-name.ts` (pure, unit-tested), `lib/companies/site-name-service.ts`, `lib/companies/site-page.ts`, `lib/companies/logo-service.ts`, `lib/finder/service.ts` (`addFinderLookupToLead`), `lib/finder/service.test.ts`, spec §1.5 Finder item 7, and `docs/reference/finder.md`. Typecheck, lint, and the full suite pass (1,248 tests in 92 files). The parser was checked against the live getatano.com page; the Finder add flow is not yet browser-verified, and nothing is deployed.

## 2026-11-25 — Remembered per-page table picker

- **Added:** Every table footer's left side now has a **per-page** select offering **25**, **50**, and **100**, with **Page X of Y · N total** beside it; Previous/Next stay on the right. Choosing a size resets to page 1 and applies to every table in the browser — People, Companies, Suppression, All sequences, the wizard audience — and survives later visits.
- **Changed:** The choice is stored in the `gatherer_page_size` cookie (one year, `path=/`, `samesite=lax`). The People, Companies, and Suppression server pages read it as the default only when `?page_size=` is absent; an explicit URL size wins, and a URL value outside 25/50/100 falls back to the remembered/default 50. The client-paginated sequences and wizard-audience tables subscribe to the cookie with `useSyncExternalStore`, so a choice made in one table updates them without a remount. The API's `page_size` validation remains 1–100. The footer still shows the page and total; only the left-side text/control layout changed.
- **Why:** Ben asked to change rows per page from the table footer and have that choice stick across lists and tables instead of resetting.
- **Where:** `lib/pagination.ts` (options, parsing, `resolvePageSize`), new `lib/pagination-preference.ts` (server cookie read) and `lib/pagination-preference-client.ts` (browser store), new `components/common/page-size-select.tsx`, `components/common/table-pagination.tsx`, `components/common/data-table.tsx`, `app/(app)/leads/page.tsx`, `app/(app)/leads/companies/page.tsx`, `app/(app)/settings/suppression/page.tsx`, and the five table workspaces. No migration, schema, API, or data change. Typecheck, lint, **1,231 tests in 90 files**, and `npm run build` pass; not browser-verified.

## 2026-11-25 — Inbox thread messages as bordered cards

- **Changed:** Each message in the Inbox conversation is a full bordered card instead of a left rule and a bare body: rounded corners, a light gray border, the sender and timestamp on one row, and own messages (sent from a connected mailbox) tinted Gatherer blue so the two sides of a thread separate at a glance.
- **Fixed:** Email bodies in the sandboxed frame no longer leave a large blank tail. The frame was sized from `document.documentElement.scrollHeight`, which is always at least the frame's own viewport, so a one-line message reserved 160 px of empty space. It now measures the body, keeps the last block's margin inside the body box (`display: flow-root`), and re-measures through a `ResizeObserver` as fonts and images settle, so the card hugs its content.
- **Where:** `components/inbox/thread-view.tsx`, `components/common/email-body.tsx`. Typecheck and lint pass. Browser-checked locally on `/sequences/inbox`; not deployed.

## 2026-11-25 — Over-limit bios are condensed, not truncated

- **Changed:** A generated bio that lands over the 65-word / 400-character limit is no longer cut off mid-sentence. `fitBio` (`lib/bio/adjust.ts`) asks DeepSeek once to rewrite its own grounded three sentences within the limit, re-grounds the rewrite against the same search corpus, and returns it. `capBio` now runs only as a last-resort fallback when the rewrite fails, is ungrounded, or is still too long, so the stored bio can never exceed the limit.
- **Changed:** `extractThreeSentences` no longer applies `capBio`; it returns the grounded three sentences intact so the pipeline can measure and condense them. Both the People/Companies profile bios and the Finder bio use the shared `fitBio` path. The cards still cap on display for older cached bios.
- **Why:** Ben asked that bios be adjusted to fit the length constraint instead of being truncated, while never exceeding it.
- **Where:** `lib/bio/text.ts` (`bioFitsLimits`; extraction no longer truncates), `lib/bio/prompts.ts` (`BIO_SHORTEN_INSTRUCTIONS`, `buildBioShortenPrompt`), `lib/bio/adjust.ts`, `lib/bio/service.ts`, `lib/finder/service.ts`, and tests in `lib/bio/{text,adjust}.test.ts`. Typecheck, lint, and the `lib/bio` suite pass; the full suite has one unrelated failure in `lib/finder/service.test.ts` from an in-progress company-name change.

## 2026-11-25 — Default template pin and a quieter Defaults page

- **Added:** A **Default template** selector on Settings > Defaults. The chosen template is pinned to the top of the Templates list and marked with a small **Default** badge; **None** clears it. The setting is nullable, and deleting the template clears it through `on delete set null` instead of blocking the delete. The wizard's template picker keeps its own newest-first order.
- **Changed:** The Settings > Defaults page no longer shows the explanatory line under each setting name (Timezone, Days, Start/End time, Daily cap, Min/Max gap). The labels and controls sit directly against each other, and the freed vertical space holds the new template selector.
- **Why:** Ben asked to remove the captions and use the space to set a default template that appears first in the Templates section without choosing it each time.
- **Where:** migration `20261125120000_settings_default_template.sql` (additive nullable `settings.default_template_id` referencing `templates(id) on delete set null`; **applied to the linked project on 2026-11-25**), `lib/settings/schema.ts`, `lib/supabase/settings.ts`, `app/api/settings/route.ts` (null clears; a vanished template maps to `template_not_found`), `components/settings/defaults-form.tsx`, `app/(app)/settings/defaults/page.tsx`, `app/(app)/sequences/templates/page.tsx`, `components/templates/templates-workspace.tsx`, and `lib/templates/order.ts` with tests. Typecheck, lint, **1,227 tests in 90 files**, and build pass. Not deployed or browser-verified; the app needs the migration applied before these pages load.

## 2026-11-25 — CSV bulk import and AI table autofill

- **Added:** A **CSV-only bulk import** on the People and Companies pages. **Import CSV** sits beside Import lead / Add company and opens a dialog that parses the file in the browser, auto-suggests a mapping from common header names (`Full Name`, `email`, `Company`, `job title`, `LinkedIn`; `Company name`, `website`, `location`, `size`, `tags`), lets the user correct the mapping, and previews the first five mapped rows. The import targets the current list of the page's type; the server re-parses and re-validates every row with the same Zod create schemas as manual entry, writes through `createLead`/`createCompany`, skips duplicate emails, applies company tags best-effort, and reports imported/skipped/failed counts plus row-level errors. Limits: `.csv`/CSV MIME, 2 MB, 1,000 data rows. `POST /api/import/csv`.
- **Added:** An **Autofill** action in the People and Companies selection toolbar, beside Lists. It fills only fields that are currently empty — People: job title, company, email, LinkedIn; Companies: website, location, size — using one Tavily search and one grounded DeepSeek extraction per row; email comes only from the finder (`valid`/`accept_all`) when a grounded company domain or LinkedIn handle is available. Existing values are never written. A field that cannot be grounded shows “Not found” in its cell for four seconds, then clears; saved values appear immediately and the table refreshes once at the end. Ids are chunked at 10 per request and rows run three at a time. `POST /api/autofill`.
- **Why:** Ben asked for bulk CSV imports tied to the Gatherer table columns and for an AI action that completes partially filled rows instead of editing them one at a time.
- **Where:** `lib/import/{csv,csv-service}.ts` (pure parser/header aliases/mapping and the per-row service), `app/api/import/csv/route.ts`, `components/import/csv-import-dialog.tsx`, `lib/autofill/{types,schema,prompts,service}.ts`, `app/api/autofill/route.ts`, `components/common/use-autofill.ts`, the two workspaces' headers and selection bars, `lead-columns.tsx`/`company-columns.tsx` (transient value/notice maps), and `EditableCell` (optional `notice`). No migration, table, RLS, or grant change; writes use the existing service-role functions. Typecheck, lint, **1,222 tests in 89 files**, and `npm run build` pass. Not deployed or browser-verified; autofill needs `TAVILY_API_KEY`, `DEEPSEEK_API_KEY`/`DEEPSEEK_MODEL`, and (for email) `GENERECT_API_KEY`.

## 2026-11-25 — Bio failures report a reason

- **Fixed:** Profile-bio generation no longer collapses every failure into “No bio could be generated.” The service now returns a `reason` (`not_configured`, `search_failed`, `empty_results`, `model_failed`, or `ungrounded`), logs that reason plus the provider kind server-side with no names, emails, or search text, and the profile card shows specific copy. A missing Tavily/DeepSeek key in a deployment now says so instead of looking like a data problem; an empty search and an ungrounded answer are distinguished too.
- **Root cause found:** the documented model ID was invalid. `DeepSeek V4.1 Flash-1017` is rejected by `api.deepseek.com` with 400 (“The supported API model names are deepseek-flash, deepseek-v4-pro”); with that value in `DEEPSEEK_MODEL`, every bio failed. The spec, setup checklist, `CLAUDE.md`, the Finder reference, and `.env.example` now use **`deepseek-flash`**; the deployed environment needs `DEEPSEEK_MODEL=deepseek-flash` and a redeploy.
- **Why:** Bios were failing with a generic message while the exact provider pipeline was verified working locally against both Tavily and DeepSeek; the cause was hidden by the silent degradation path and a stale model ID in the setup docs.
- **Where:** `lib/bio/service.ts`, `components/common/contact-profile-dialog.tsx`, `lib/bio/service.test.ts` (reason cases), `docs/reference/contact-profiles.md`, `gatherer-project-spec.md`, `gatherer-setup-checklist.md`, `CLAUDE.md`, and `.env.example`. Typecheck, lint, 1150 tests in 86 files, and build pass. **Merged to `main` at `4046517` (branch `m7-bio-failure-reasons-2026-11-25-011107`, kept).**

## 2026-11-25 — M7 merged to main

- **Changed:** The M7 work — Finder, the swappable Generect provider, LinkedIn lead import, contact profile cards and bios, company logos, multi-list add, highlighted-row list pickers, cross-folder list moves, optional lead emails, idempotent draft creation, and three review passes — is merged to `main` at merge commit `4dc973e` (branch `milestone-7-finder-import-profiles-2026-11-24-022320`, kept). Not deployed or production-verified; migration `20261124120000` is applied to the linked project.
- **Why:** Every merge-blocking review finding is fixed and the checks pass; deployment and production verification are the remaining milestone steps.
- **Where:** merge commit `4dc973e`; no new code in this entry. Typecheck, lint, 1147 tests in 86 files, and build pass on the merged tree.

## 2026-11-25 — M7 review High/Medium fixes; Low notes deferred to M8

- **Fixed (High):** the wizard preview's base render no longer breaks on a subjectless follow-up with a per-recipient subject override. The base's inherited subject now comes from the step's own subject source (`inheritedSubjectForStep`), so a recipient override cannot blank it; when a step needs the override to render at all, `renderPreviewBase` computes the subject and body bases independently, so a body repair cannot freeze the subject (and vice versa). Regression tests cover both fields.
- **Fixed (Medium):** a new Finder search clears the bio-request marker, so an aborted or failed bio request can be retried; a cached bio is still never re-bought.
- **Applied (deployment):** migration `20261124120000_sequence_create_idempotency.sql` was applied to the linked project on 2026-11-25 (`npx supabase db push --remote`); nothing remains pending for this branch.
- **Deferred to M8 (Low):** one-word Finder name shows a domain error; list-refile error mapping and non-transactional move+rename; idempotent create retry does not reconcile a changed name/audience; import cache-write failure is unlogged; `isFinderLookup` does not validate `bio`; the logo fetch's denylist SSRF guard and one-chunk read overrun; stale helper-extraction comments; and the late “Added to …” message can show on a later result. None affects send or data safety.
- **Why:** Clear the blocking/High/Medium findings from the second `/review-branch` pass and schedule the remaining Low notes for the next milestone.
- **Where:** `lib/sequences/preview-base.ts` (new), `app/api/sequences/[id]/preview/route.ts`, `components/finder/finder-workspace.tsx`, `lib/sequences/preview-base.test.ts` (new). Typecheck, lint, **1,147 tests in 86 files**, and `npm run build` pass.

## 2026-11-24 — M7 review fixes and deferred-helper cleanups

- **Fixed:** Profile-card **Regenerate** now actually replaces a stored bio: both bio routes accept an optional `{ regenerate: boolean }` body, the service skips the cache short-circuit when set, and the dialog sends it from Regenerate (Generate remains a normal request). A failed regeneration saves nothing and leaves the old bio in place.
- **Fixed:** The Finder page has an `error.tsx` boundary. `POST /api/finder/search` sets `maxDuration = 60`. A Finder bio cache-write failure still returns the generated bio (best-effort, logged). A failed `found_emails` insert returns the paid provider result with `persisted: false` — the page shows the email read-only and disables Add/Bio until a search stores it — instead of a 500. The Finder workspace nulls the aborted bio request and checks `signal.aborted`, so a previous search's bio cannot appear under a later result.
- **Changed:** Editing one field in the wizard **Preview** no longer freezes the other: the preview response returns the step's own render as `base_subject`/`base_html`, and the save helpers store null (inherit) for any field still equal to it or blank. Editing only the subject lets later template or lead-data changes still reach that recipient; an override that repairs a step which cannot render alone is kept (`has_subject_source` was removed).
- **Changed:** Refiling a list through the edit dialog now goes through `move_list` (target container's complete order with the moved list appended, source renumbered), so positions never duplicate or gap.
- **Changed:** The duplicated helpers are single modules: `selectInBatches` (`lib/supabase/batch.ts`) and `emailDomain` (`lib/email/domain.ts`), the latter now shared by the audience classifier, opt-out flow, and bio service.
- **Added:** Idempotent draft creation: `POST /api/sequences` accepts a browser `client_token` (migration `20261124120000_sequence_create_idempotency.sql` adds nullable `sequences.client_token` and a partial unique index; applied to the linked project on 2026-11-25), and the wizard reuses one token per draft, so a retry after a lost response returns the existing draft instead of a second empty one.
- **Why:** Clear the blocking and Medium findings from the M7 branch review and the non-blocking review notes deferred from M5.
- **Where:** `lib/bio/{service,schema}.ts`, `app/api/{leads,companies}/[id]/bio/route.ts`, `components/common/contact-profile-dialog.tsx`, `components/finder/{finder-result,finder-workspace}.tsx`, `lib/finder/{service,types}.ts`, `app/api/finder/search/route.ts`, `app/(app)/finder/error.tsx`, `lib/supabase/{batch,lists,sequences}.ts`, `lib/email/domain.ts`, `lib/sequences/{schema,audience}.ts`, `lib/supabase/templates.ts`, `app/api/sequences/route.ts`, `components/sequences/wizard/sequence-wizard.tsx`, and the related tests. Typecheck, lint, **1132 tests in 85 files**, and `npm run build` pass.

## 2026-11-24 — Import company removed; Add company only

- **Removed:** The LinkedIn **Import company** feature is gone at Ben's request. The Companies page now has only **Add company**. Deleted `POST /api/companies/import`, `components/companies/import-company-dialog.tsx`, the company snippet/AI extraction (`extractCompanyFromSnippet`, the company prompt/schema/grounding, `pickCompanyWebsite`, `readSizeFromResults`), the company prefill props on `CompanyDialog`, and their tests. **Import lead** is unchanged.
- **Why:** Ben wants company creation to be manual; the import path was producing wrong fields and is no longer wanted.
- **Where:** `app/api/companies/import/**`, `components/companies/{import-company-dialog,companies-workspace,company-dialog}.tsx`, `lib/import/{types,service,profile,extract}.ts`, and `lib/import/{profile,service,extract}.test.ts`. No schema, migration, or database change. Typecheck, lint, 1123 tests in 84 files, and build pass.

## 2026-11-24 — Company import fills website and size

- **Fixed:** LinkedIn company import was returning only name and location for pages like Sway — and then guessed the wrong website (`swaysolutions.com` instead of `swaysolutions.com.au`). The company search adds `employees` to the slug so LinkedIn's indexed snippet includes the size block; the snippet reader now prefers the stated **Company Size range** (`2-10 employees`) over a current headcount, and takes the website from the page's Website field or an **About contact email/link** (`contact@swaysolutions.com.au` → `swaysolutions.com.au`), ignoring free-mail, social, and aggregator domains. `Headquarters:`/`Locations` are read directly. One open-web search remains only as a last resort when the page states neither field.
- **Why:** Ben imported Sway and expected the LinkedIn page's own size range and About website to prefill.
- **Where:** `lib/import/profile.ts` (snippet parsing, About email/link, size priority, `pickCompanyWebsite`, `readSizeFromResults`), `lib/import/service.ts` (the company query and conditional fallback), `lib/import/extract.ts` (aggregator list, size prompt, token grounding), and tests in `lib/import/{profile,service}.test.ts`. Live check: Sway Solutions returns `swaysolutions.com.au`, `Sydney, NSW 2000, AU`, and `2-10 employees`. No LinkedIn page is fetched. Typecheck, lint, 1144 tests in 84 files, and build pass.

## 2026-11-24 — Mailbox "Next send" column removed; queue page recorded as a V1 idea

- **Removed:** The Settings > Mailboxes table no longer has the **Next send** column (the per-mailbox `next_send_not_before` timestamp). Mailbox, Status, Daily cap, Token age, and Actions remain.
- **Why:** The random 2–5 minute gap between sends makes the timestamp more confusing than useful there; Ben would rather inspect the actual sending queue.
- **Added (docs only):** A V1 later-version idea in spec §1.7: a **Queue page** in the Sequences area showing the emails needing to send — what is scheduled and waiting, the mailbox, when it is due, and any hold or block — as a read-only view of the existing `messages` queue. Its shape and open questions are recorded; nothing is built.
- **Where:** `components/settings/mailboxes-workspace.tsx` (header, cell, and the now-unused date-formatter import); spec §1.7 and `project_status.md` "Later versions (not scheduled)". No schema, API, or scheduling change; `mailboxes.next_send_not_before` still drives the engine.

## 2026-11-23 — People portraits removed; initials only

- **Removed:** The people-photo feature is gone at Ben's request: leads show the initials badge again. Deleted the Tavily portrait search and `POST /api/leads/photos`, `lib/leads/{photo,photo-service}.ts` and its tests, the People-page backfill, the Tavily image support, and the avatar's portrait sizing.
- **Unchanged:** Companies keep their auto-generated website logos, fitted with `object-contain` so the whole logo sits inside the circle.
- **Why:** Ben wants people to stay as initials; the portrait search added cost and uncertainty without being wanted.
- **Where:** `components/common/contact-avatar.tsx`, `components/leads/{lead-columns,leads-workspace}.tsx`, `lib/leads/types.ts`, `lib/supabase/leads.ts`, `lib/providers/{tavily,tavily-format}.ts`, deleted `app/api/leads/photos/**` and `lib/leads/photo*.ts`. The applied `leads.photo_url`/`photo_checked_at` columns are left in place but unused; dropping them needs a new migration and Ben's approval. Typecheck, lint, 1131 tests in 84 files, and build pass.

## 2026-11-23 — People portraits via Tavily; avatar fitting fixed

- **Changed:** People avatars no longer show the LinkedIn mark. Each lead with a LinkedIn URL gets one Tavily image search (name + company + "headshot"); an image is used only when its title or description names the person (preferring a company match), with logo/banner captions rejected. The chosen URL is stored in `leads.photo_url`, and `photo_checked_at` records the lookup even on a miss so each lead is searched once. The People page backfills the visible leads in batches of 12.
- **Why:** Ben wanted the actual person's face in the contact badge, not a generic LinkedIn icon, and asked for correct cropping. A LinkedIn-only image search returns no images, and the spec forbids fetching LinkedIn, so Tavily supplies portraits from the open web.
- **Display:** Company logos use `object-contain` (the full logo inside the circle), portraits use `object-cover object-top` (fills the circle, keeps faces), and a failed image reveals the initials underneath.
- **Where:** migration `20261123160000_lead_photos.sql` (additive: `photo_url`, `photo_checked_at`; applied to the linked project on 2026-11-23), `lib/leads/{photo,photo-service}.ts`, Tavily image results in `lib/providers/{tavily,tavily-format}.ts`, `POST /api/leads/photos`, the automatic backfill in `components/leads/leads-workspace.tsx`, and `components/common/contact-avatar.tsx`. Typecheck, lint, 1142 tests in 85 files, and build pass; no browser run yet.

## 2026-11-23 — Automatic company logos and LinkedIn avatars

- **Added:** A company's contact avatar now shows the company's website icon when one can be found, and a person with a LinkedIn URL shows the LinkedIn mark. The icon is discovered once when the company is created or its website changes: the server reads the homepage (4s timeout, 256KB cap), prefers the apple-touch icon, then an SVG, then the largest declared favicon, and stores the resulting URL in the new `companies.logo_url`. Unreachable sites, pages without an icon, and image-load failures all fall back to the existing initials avatar.
- **Why:** Ben wanted a company's logo to appear automatically from its website, and a LinkedIn profile to be recognizable at a glance instead of a pastel initial.
- **Where:** `lib/companies/logo.ts` (pure icon discovery and host guard), `lib/companies/logo-service.ts` (bounded fetch), `lib/supabase/companies.ts` (resolve on create and on website change, select `logo_url`), `components/common/contact-avatar.tsx` (logo / LinkedIn / initials), the People and Companies columns and profile cards, `lib/companies/logo.test.ts`, and migration `20261123150000_company_logos.sql` (additive: nullable `companies.logo_url` with an http(s)/500-character check; applied to the linked project on 2026-11-23). Typecheck, lint, and 1131 tests in 84 files pass; no browser run yet.

## 2026-11-23 — LinkedIn import picks the main current role, not the newest one

- **Changed:** The deterministic LinkedIn profile reader no longer takes the first `… at … (… to present)` experience entry. It scores every current entry against the profile's own headline and About text, prefers the role at the company the headline names, uses longer tenure as a tiebreak, and penalizes advisor/board/consultant/investor/mentor titles unless the profile presents one as primary. A headline that names a company absent from the experience list wins when every listed current role is a side role. The DeepSeek extraction prompt now applies the same rule instead of asking for "the current" role.
- **Why:** A profile can list a recent advisor or board seat above the person's actual job (for example, "Advisor at Beta" above "Chief Executive Officer at Alphabet"). Importing the newest entry prefilled the wrong company and title.
- **Where:** `lib/import/profile.ts` (`readExperience`, `chooseMainRole`, and the matching/tenure/side-role scoring helpers), `lib/import/extract.ts` (`LEAD_EXTRACTION_INSTRUCTIONS`), `lib/import/profile.test.ts` (seven cases), and `docs/reference/finder.md`. No API, schema, or UI change. Typecheck, lint, and 1129 tests in 84 files pass.

## 2026-11-23 — AI personalization moved to later versions; reliability becomes M8

- **Changed:** DeepSeek personalization is no longer an MVP milestone. It moves to spec §1.7 as a V1 later-version item (with its requirements retained), and **M9 (reliability, observability, and failure-proofing) is renumbered M8**. MVP is now M0–M8.
- **Why:** Ben judged personalization more advanced than needed right now, while reliability matters for real sending.
- **Where:** spec §1.5, §1.6, §1.7, §2.3–§2.9; `project_status.md`, `CLAUDE.md`, `architecture.md`, `README.md`, `reference_docs.md`, `docs/reference/{reliability,demo-site}.md`, and the `/change-docs`, `/git-branch`, and `/production-verification` commands. Docs only; no code, schema, or API change. Historical changelog entries keep their original milestone numbers.

## 2026-11-23 — People and Companies profile cards with generated bios

- **Added:** Single-clicking a lead's or company's name now opens a read-first profile card instead of the edit form: contact avatar, name, and the record's key facts on the left (email/company/title/LinkedIn for a person; website/location/size/tags for a company), and a three-sentence bio on the right. When no bio is cached, the card shows **Generate bio**, which runs one Tavily search and one DeepSeek summary, grounds the result with the shared bio splitter, and caches it on the record. **Edit** opens the existing form; double-click still edits the name cell inline.
- **Length and resilience:** every generated bio is capped at **65 words / 400 characters** (`lib/bio/text.ts`, shared with the Finder bio; both prompts ask for it and `capBio` enforces it), and cards apply the cap again on display so older cached bios cannot stretch the popup. The cache write is best-effort: a generation still returns and shows the bio if the save fails, with the underlying message logged and surfaced in development.
- **Relevance and persistence:** the person prompt now requires a professional biography — current role, relevant career background, and one notable work fact — and forbids college clubs, sports, hobbies, volunteering, and personal life (education only when directly relevant); the company prompt stays on the business. A bio is stored once per contact and never regenerated automatically; the workspace also keeps generated bios in a session map so closing and reopening a card shows the same text immediately, and a deliberate **Regenerate** action replaces a stored bio on request.
- **Why:** Ben wanted a single click on a lead or company to show who they are and what they do, like the Finder result, rather than jumping straight into an edit form.
- **Where:** migration `20261123140000_contact_bios.sql` (additive: `bio`, `bio_sources`, `bio_generated_at` on `leads` and `companies`; applied to the linked project on 2026-11-23), `lib/bio/{prompts,text,service}.ts` (the Finder bio now re-exports the shared prompts/splitter), `POST /api/leads/:id/bio`, `POST /api/companies/:id/bio`, `components/common/contact-profile-dialog.tsx`, `components/{leads,companies}/**`, and `lib/supabase/{leads,companies}.ts`. A Finder add copies the lookup's cached bio onto the new lead. Typecheck, lint, and the full suite and build pass; the profile card is not browser-tested and the bio is not production-verified.

## 2026-11-23 — List pickers use highlighted rows

- **Changed:** Every list picker now uses Gatherer-blue highlighted rows instead of checkboxes: the Finder **Add to lists** dialog, the People/Companies bulk **Lists** dialog (add and remove, with a partial highlight when only some of the selection is in a list), and the **Lists** field in the Add/Edit lead dialog. Tapping a row toggles it.
- **Why:** Ben prefers the highlight interaction the Finder dialog used and wants it consistent across the app.
- **Where:** `components/lists/list-option.tsx` (new shared row), `components/finder/add-to-list-dialog.tsx`, `components/lists/list-membership-dialog.tsx`, `components/leads/lead-dialog.tsx`. No API or schema change; typecheck and lint pass.

## 2026-11-23 — Finder result card and multi-list Add

- **Changed:** The Finder result now looks like a People-table row: a contact-avatar initials badge beside the name and email, with the three-sentence bio in a right-hand column (left-bordered at `sm` and up, stacked below on mobile). The **Add to lists** dialog adds the new lead to every chosen list in one click (1–50 unique lists); the card then reports the number of lists.
- **Why:** Ben wanted the result to read as a lead at a glance and to file one contact into several lists at once instead of one list per add.
- **Where:** `components/finder/{finder-result,add-to-list-dialog,finder-workspace}.tsx`, `lib/finder/{schema,service}.ts`, `POST /api/finder/:id/add` (now `list_ids`, reusing `listIdsSchema` from `lib/leads/schema.ts`), and tests in `lib/finder/{schema,service}.test.ts`. No schema or migration change. Typecheck, lint, 1087 tests in 80 files, and build pass; Tavily and DeepSeek were verified live for the John Ott / compliment.ai lookup (five results, three grounded sentences).

## 2026-11-23 — Research page recorded as a V1 later-version idea

- **Added:** A planned V1 **Research** page in spec §1.7: one place to go deeper on a lead or company and keep the findings and notes with that record instead of scattered across tabs.
- **Why:** Ben wants the idea on the roadmap, but its shape is deliberately open — whether it is a top-level page or a record tab, one note versus a timestamped notebook, hand-written versus AI-assisted research, and whether it spans leads and companies — so the open questions are recorded instead of a design.
- **Where:** spec §1.7; `project_status.md` "Later versions (not scheduled)". No code, schema, or API change; nothing is scheduled and it is not part of M0–M8.

## 2026-11-23 — Sidebar drag-and-drop moves lists between folders

- **Added:** Dragging a list row in the sidebar can now drop it into a different folder, or into Unfiled, instead of only reordering it inside its own container. The hovered row decides the position, dropping over a folder header appends to that folder's end, and an empty Unfiled drop zone appears during a list drag. The source container is renumbered so the move leaves no gap, and dropping back on the source container is a plain reorder. Folders themselves stay top-level (no nested folders).
- **Why:** Ben could reorder lists but could not move one from a folder such as Lehigh into another folder, or out of Unfiled, without opening the list's edit dialog.
- **Where:** `lib/lists/tree-edit.ts` (new pure tree order/move helpers), `components/lists/list-panel.tsx` (cross-container drag preview, drop targets, `persistMove`), `POST /api/lists/move`, `lib/supabase/lists.ts` `moveList`, and migration `20261123130000_move_list_between_folders.sql` (additive: service-role-only `move_list` RPC, applied to the linked project on 2026-11-23). Typecheck, lint, 1084 tests in 80 files, and build pass; not browser-tested.

## 2026-11-23 — Leads can be saved without an email

- **Changed:** A lead's email is now optional. The Add/Edit lead form, inline email cell, `POST /api/leads`, and `PATCH /api/leads/:id` accept a blank, null, or omitted email and store NULL; `leads.email` remains `citext` and unique when present. Import lead already prefilled a blank email when the finder had no verified address — that lead can now be saved, so LinkedIn-only contacts can be organized and reached there. A blank email no longer shows an “Enter it here” note. `LeadRow.email` and `AudienceLead.email` are nullable end to end.
- **Safety:** Sending still requires an address. The sequence wizard classifies a lead with no email as **Blocked — No email address**, so it is never selectable or passed to `launch_sequence()`; the engine also maps a cleared email on an already-enrolled lead to `invalid_recipient` (a clean failure) instead of crashing on a null.
- **Why:** Many contacts have no verified email; Ben still wants to record and organize them, often to reach out on LinkedIn.
- **Where:** migration `supabase/migrations/20261123120000_leads_email_optional.sql` (applied to the linked project on 2026-11-23), `lib/leads/{schema,types}.ts`, `lib/supabase/leads.ts`, `lib/sequences/{types,audience}.ts`, `lib/supabase/{sequences,messages,enrollments}.ts`, `lib/engine/types.ts`, `components/leads/{lead-dialog,lead-columns}.tsx`, `components/sequences/wizard/{audience-columns,audience-stage,wizard-utils}.tsx`, and tests in `lib/leads/schema.test.ts` and `lib/sequences/audience.test.ts`. Typecheck, lint, **1073 tests in 79 files**, and build pass (one DeepSeek env test timed out under full parallel load and passed when re-run alone).

## 2026-11-23 — Finder "Add to list" fills the lead's company

- **Fixed:** Adding a Finder result to a list now stores the searched company domain (for example `acme.com`) as the lead's company instead of leaving it blank. The name and email were already carried over; the company was the one fact the lookup held but discarded.
- **Why:** Ben expected the company he types into the Finder search to appear in the People table with the found contact.
- **Where:** `lib/finder/service.ts` (`addFinderLookupToLead`), `lib/finder/service.test.ts`, and spec §1.5 / `docs/reference/finder.md`. No schema or API change.

## 2026-11-20 — Finder vendor moves from Hunter to Generect

- **Added:** `lib/finder/generect.ts`, a Generect Find email adapter behind the existing `EmailFinderProvider` interface: `POST https://api.generect.com/api/v1/email/find/` with `Authorization: Token <key>`, looking up by LinkedIn profile URL (imports) or first/last name + company domain (Finder search). It maps Generect's `result` (`valid`/`invalid`/`unknown`) and `catch_all` (→ `accept_all`) to the existing statuses, stores a null `valid_email` as `unknown`, and treats a `meta.status: "error"` body as unavailable. `lib/finder/provider.ts` now returns it; `hunter.ts` is kept for a one-line revert.
- **Changed:** Cache rows are tagged with the adapter's `name` (`generect`), so the two vendors' `found_emails` rows never satisfy each other's lookups; `provider` is now a required argument in the `found_emails` repository. A new `insufficient_funds` provider kind maps HTTP 402 (Generect's "Insufficient funds") to `402 finder_insufficient_funds` instead of the misleading invalid-domain message. `.env.example` and `lib/env.ts` gained `GENERECT_API_KEY`; `HUNTER_API_KEY` is read only if Hunter is selected.
- **Why:** Hunter requires a paid subscription before it issues an API key; Generect bills only when a valid email is found, which fits Ben's low volume.
- **Where:** `lib/finder/{generect,provider,service,types,domain}.ts`, `lib/import/service.ts`, `lib/providers/http.ts`, `lib/env.ts`, `.env.example`, `app/api/finder/search/route.ts`, `lib/api/error-copy.ts`, `lib/supabase/found-emails.ts`, and tests (`lib/finder/generect.test.ts` is new). Generect returns no employer or position, so the import form's employer/title gap-fill is now inert. Typecheck, lint, **1071 tests in 79 files**, and build pass. `GENERECT_API_KEY` is not set and no live Generect lookup has been run; an equivalent 10-lookup spot-check is still owed.

## 2026-11-20 — Remove the Beast Mode easter egg

- **Removed:** The Beast Mode easter egg is gone: the triple-tap logo activation, the dark `.beast` palette with its `#FF5F1F` accent, the orange logo and favicon swap, the floating muted video pop-up, the audio track, and the inverted email bodies. The app always renders in its normal light theme.
- **Why:** Ben asked to remove the easter egg (video, music, and dark mode) and nothing else.
- **Where:** deleted `components/app-shell/beast-mode.tsx` and `public/beast/` (video, audio, orange lockup, favicon); removed the `useBeastMode`/`BeastModeProvider`/`BeastModeVideo` wiring from `components/app-shell/{app-shell,left-nav,logo}.tsx`, the `useBeastModeActive` inversion from `components/common/email-body.tsx`, and the `.beast`/`.beast-invert` rules from `app/globals.css`. Typecheck and lint pass; not browser-tested.

## 2026-11-20 — One Lists dialog replaces Add to list / Remove from list

- **Changed:** The People and Companies selection bars now have a single **Lists** button instead of two buttons. It opens one dialog listing every list with a checkbox: checked when the whole selection belongs to it, indeterminate when only some members do, and empty otherwise. Saving applies the boxes the user changed — a newly checked list adds the selection and a newly unchecked list removes it — in one request, so unchecking the current list and checking another moves the records in one step. Unchecking every list removes those memberships only; the records are not deleted. The button stays disabled until at least one box differs from its original state.
- **Why:** Ben found the two separate dialog flows repetitive and asked for the same window to add and remove.
- **Where:** `components/lists/list-membership-dialog.tsx` (single-mode dialog), `components/{leads,companies}/*-workspace.tsx` (one toolbar button, per-list membership counts), `lib/lists/schema.ts` (`set_lists` with `add_list_ids` / `remove_list_ids`, replacing `add_lists`/`remove_lists`), `lib/supabase/{leads,companies}.ts` (`setLeadLists` / `setCompanyLists`), `app/api/{leads,companies}/bulk/route.ts`, and `lib/lists/schema.test.ts`. Typecheck, lint, **1057 tests in 78 files**, and build pass locally; not browser-tested.

## 2026-11-20 — Fix LinkedIn import (exact-page search, snippet fallback, Hunter by handle)

- **Fixed:** LinkedIn import failed with `import_unavailable` ("The import is unavailable right now") whenever the DeepSeek call failed, because the extraction had no other source. The local `DEEPSEEK_API_KEY` is rejected by `api.deepseek.com` with 401 (`Authentication Fails … api key … is invalid`), so every import hit that path. Import now works end to end with or without the model.
- **Changed:** The Tavily search is now the page **slug** with `include_domains: ["linkedin.com"]` (ten results) instead of the pasted URL, and only a result whose URL is that exact page is accepted — search for the URL used to return other people named Daniel Cohen, which could prefill the wrong person. `lib/import/profile.ts` (new, pure) locates the page and reads name/company/title (or company name/website/location/size) from its own snippet; the grounded DeepSeek extraction still runs when configured and takes precedence, and any model failure degrades to the snippet instead of failing. Hunter now runs with `linkedin_handle` (full name and company/domain as corroboration) and its resolved employer/position fill gaps; a 404 is reported as `email_not_found` rather than a lookup failure.
- **Why:** Ben reported that Import lead was unavailable and that pasting a LinkedIn URL should simply prefill the lead.
- **Where:** `lib/import/{service,profile,extract}.ts`, `lib/providers/tavily.ts` (`includeDomains`), `lib/finder/{types,hunter,service}.ts` (`linkedin_handle`, `position`, `company`), tests in `lib/import/{profile,service}.test.ts` and `lib/finder/hunter.test.ts`; deep dive in [`docs/reference/finder.md`](docs/reference/finder.md). Live checks (2026-11-20, local): `danielacohen04` → Daniel Cohen / Lehigh University / Finance and Accounting Major (no email; student profile), `satyanadella` and `williamhgates` → full fields and a verified email. Typecheck, lint, **1054 tests in 78 files**, and build pass. Still not deployed; a valid `DEEPSEEK_API_KEY` is needed to verify the AI path and the Finder bio.

## 2026-11-19 — M7 Finder and LinkedIn import (local)

- **Added:** The Finder page and its owner-gated APIs: `POST /api/finder/search` (cached Hunter Email Finder lookup; cache hit spends no credit), `POST /api/finder/:id/bio` (one Tavily search plus one DeepSeek call for a grounded three-sentence bio, cached on the row), and `POST /api/finder/:id/add` (creates a lead in a chosen list only on click). Only `valid`/`accept_all` display; every other status is stored in `found_emails` but hidden, and no bio is generated for it. Hunter sits behind the `EmailFinderProvider` interface with a single swap point in `lib/finder/provider.ts`. **Import lead / Import company** buttons now sit beside Add on the People and Companies pages; `POST /api/leads/import` and `POST /api/companies/import` classify the pasted LinkedIn URL, run one basic-depth Tavily search, extract strict-JSON fields with DeepSeek, ground every value in the results (dropping ungrounded and aggregator values), and for leads run Hunter on name + company/domain. The Add form opens prefilled and nothing is saved until Add; LinkedIn is never fetched. New modules: `lib/providers/*` (one-attempt JSON fetch with `ProviderError`, Tavily adapter and result shaping), `lib/ai/deepseek.ts` (AI SDK 7 `generateText` with `Output.object`, `maxRetries: 0`), `lib/finder/*`, `lib/import/*`, and `lib/supabase/found-emails.ts`. No migration: `found_emails` and its owner-only RLS already existed.
- **Why:** M7 is the finder/cache/bio and LinkedIn-prefill milestone (spec §1.6 M7).
- **Where:** the modules above, `app/api/finder/**`, `app/api/{leads,companies}/import`, `components/finder/**`, `components/{import,leads,companies}/**`; `package.json` adds `ai@7.0.177` and `@ai-sdk/deepseek@3.0.88`; deep dive in [`docs/reference/finder.md`](docs/reference/finder.md). Typecheck, lint, **1036 tests in 77 files**, and build pass. Live checks against the linked project: `found_emails` insert/read/race re-select/cleanup; an import reaches DeepSeek; a bio failure degrades to `{ bio: null }`. The configured `DEEPSEEK_API_KEY` returned 401, so the bio and import happy paths, a browser run, and the deployment are not yet verified. Hunter spot-check: 10 lookups → 4 `valid`, 2 `accept_all`, 4 no email; no separate Verifier call.

## 2026-11-19 — Production verification of M6 (partial)

- **Changed:** M6 was exercised on production at `https://gatherer-umber.vercel.app` (assumed deployed commit `babbaee`). The Inbox listed a real reply and the sequence filter narrowed from 1 to 0 and back to 1; the thread opened with both messages in sandboxed HTML iframes; the sequence detail showed the three tabs, the Overview step timeline, the nine Performance stats, and the Engagement list with replied and not-engaged contacts, last activity, and the proxy-open tooltip; a draft showed `No contacts in this sequence.`. The four new routes returned 401 without cookies, an unknown thread returned 404 `thread_not_found`, `/leads` redirected to login, the Inbox had no horizontal scroll at 375px, and no app console errors appeared (the seven console errors were the deliberate boundary probes). A reply sent from the Inbox posted 200 and appeared in the same thread from the sending mailbox; after the 5-minute poll the Inbox still showed 1 reply, the sent reply was only an own message in the thread, and Performance/Engagement were unchanged.
- **Why:** production verification is the M6 completion gate.
- **Where:** `Core Documentation/project_status.md`, `changelog.md`, `CLAUDE.md`. Deferred: the ~6-minute inbound-reply timing and the failed-send draft/error path (the temporary-suppression refusal was blocked by the safety classifier). M6 remains In progress.

## 2026-11-19 — Merge M6 Inbox and Engagement into main

- **Changed:** M6 is merged to `main` at `83f96c0`. The branch adds the two-pane Inbox (live Gmail thread, rich HTML replies recorded in `manual_replies` with `client_token` idempotency and `pending → sent | failed | unknown` reconciliation), the three-tab sequence detail (Overview with a step timeline / Performance / Engagement), four owner-gated routes, and the Beast Mode easter egg. It also carries the `/git-main` review-fix loop, the removal of the `git-guard` hook, and the first through sixth review rounds.
- **Why:** the branch passed its bounded review loop and the full check set; deploying and verifying M6 on production is the remaining milestone gate.
- **Where:** the M6 files and migrations listed in the preceding entries; `Core Documentation/CLAUDE.md`, `project_status.md`, `changelog.md`. Typecheck, lint, **960 tests in 65 files**, and build pass. Not deployed or production-verified yet.

## 2026-11-19 — Fix the sixth M6 review round

- **Fixed:** A bottom-posted opt-out after a quoted original (“stop emailing me”, “stop sending these”, “No more emails”, “I don’t want any more emails”, “I want to stop”) is matched again as an unsubscribe. The restored forms are anchored to their own line, so a quoted original’s inline “... wrote: stop emailing” and the sequence footer still do not suppress a benign reply. Regression tests cover both sides.
- **Fixed:** A failed **Refresh conversation** after `409 reply_unknown` keeps the ready thread view and the composer mounted, so its draft and idempotency token survive; the refresh error appears above the conversation instead of replacing it. This closes a path where losing the token and retyping could resend an already-accepted reply.
- **Fixed:** The sequence-detail loading fallback no longer duplicates the header and tab chrome, and the Sequences sub-nav marks All Sequences active on the Performance and Engagement tabs.
- **Docs:** Corrected stale M6 details in `README.md` (rich replies, three tabs, 960 tests), the M6 plan and M7–M9 note in `/production-verification`, the `QUOTE_START`/test-count evidence and a broken HTML comment in `project_status.md`, and the applied-migration note in the inbox reference doc.
- **Why:** the `/git-main` review pass found the suppression regression and the refresh-failure token loss; the rest are documentation and UI corrections in the same diff.
- **Where:** `lib/poll/optout-text.ts` and its tests, `components/inbox/inbox-workspace.tsx`, `app/(app)/sequences/[id]/(detail)/loading.tsx`, `components/app-shell/nav-config.ts`, `README.md`, and the living docs. Typecheck, lint, **960 tests in 65 files**, and build pass.

## 2026-11-19 — Remove the git guard hook

- **Removed:** `.claude/hooks/git-guard.mjs` and its `PreToolUse` entry in the git-ignored `.claude/settings.local.json`. The rule that Claude never commits, pushes, merges, or rewrites history unless Ben invokes `/git-branch` or `/git-main` remains in both `CLAUDE.md` files, now as a standing instruction rather than mechanical enforcement.
- **Why:** Ben removed the hook deliberately on 2026-11-19. The `/git-main` fix loop still runs only under his typed command, so the approval rule is unchanged in practice.
- **Where:** `.claude/hooks/git-guard.mjs`, `.claude/settings.local.json` (git-ignored), `CLAUDE.md`, `Core Documentation/CLAUDE.md`, `Core Documentation/project_status.md`. No app code.

## 2026-11-19 — Fold the review-fix loop into `/git-main`

- **Changed:** `/git-main` now repeats a bounded cycle instead of stopping at the first blocking finding. Each cycle runs the `/review-branch` procedure (reviewer subagent included) plus the command's own blocking checklist, fixes Blocker/High, substantive Medium, and failed-check findings, commits and pushes each fix on the same branch through the `/git-branch` procedure, and re-reviews. It merges only when a full cycle is clean; the default cap is three review passes (`--max-cycles N`, 1–6), and the last pass is verification-only. Low, stylistic, and pre-existing findings are reported and deferred, and a fix that needs a product decision stops the loop.
- **Why:** Ben wanted merge-blocking and otherwise important review findings fixed automatically instead of stopping `/git-main`, fixing by hand, and rerunning the whole sequence.
- **Where:** `.claude/commands/git-main.md` and the workflow text in `Core Documentation/CLAUDE.md`. Ben's `/git-main` prompt still authorizes every commit and push the loop makes. No code, schema, or test changes.

## 2026-11-19 — Fix the fifth M6 Inbox review round

- **Fixed:** A `409 reply_unknown` keeps the draft and its idempotency token. The composer now offers **Refresh conversation** (a refetch that leaves the composer mounted) and the copy directs the user to press Send again to re-check, using **Start over** only after confirming nothing was sent — closing the stale-pane path that could send a second copy.
- **Fixed:** An idempotent replay is flagged `replayed` and the composer refetches instead of rendering the current draft, so an edited body is never shown as the message that was actually sent.
- **Fixed:** The opt-out matcher recognizes “no more emails”, “don’t want any more emails”, “stop (all) emails”, sentence-initial “please stop.”, and a truncated `On <date>` attribution without `wrote:`; it no longer over-suppresses “do not contact my colleague”, “I never email on weekends”, “We should stop.”, or “Let’s stop.”, and it recognizes a bottom-posted “remove me”/“take me off”/bare “unsubscribe” line.
- **Fixed:** The fresh reply token is generated at the dispatch site (the reducer is pure), numeric entities decode after the named ones (`&#38;lt;` stays literal), and the standing docs no longer enumerate per-fix commit SHAs; the browser-verification wording is consistent.
- **Why:** the fifth `/review-branch` round found the residual duplicate path, the matcher misses and over-suppressions, the replay-body misrepresentation, and doc drift.
- **Where:** `components/inbox/{reply-composer,inbox-workspace}.tsx`, `lib/inbox/{reply-service,reply-draft,reply-text}.ts`, `lib/poll/optout-text.ts`, `lib/api/error-copy.ts`, tests, and the living docs. No migration. Typecheck, lint, **953 tests in 65 files**, and build pass.

## 2026-11-19 — Fix the fourth M6 Inbox review round

- **Fixed:** The composer keeps one idempotency token for the life of the draft; editing no longer rotates it, so a lost-response retry after an edit stays idempotent. Only a confirmed 200 or the new **Start over** action rotates it. The lifecycle is a pure reducer (`lib/inbox/reply-draft.ts`) with tests.
- **Fixed:** The opt-out matcher normalizes smart apostrophes, matches “do not send”/“never email”, and recognizes bottom-posted “please unsubscribe me”/“don’t email me” in the post-quote tail without matching a quoted footer’s generic “unsubscribe”.
- **Fixed:** `/api/engagement?sequence_id=` treats an empty value as all sequences, matching `/api/inbox`; stale docs (working tree, M6–M9 planned, ambiguous-reported-failed, duplicate mailbox sentence) were corrected.
- **Why:** the fourth `/review-branch` round found the token bound to the body text, matcher misses, and doc drift.
- **Where:** `components/inbox/reply-composer.tsx`, `lib/inbox/reply-draft.ts`, `lib/poll/optout-text.ts`, `app/api/engagement/route.ts`, tests, docs. No migration. Typecheck, lint, **933 tests in 65 files**, and build pass.

## 2026-11-19 — Fix the third M6 Inbox review round

- **Changed:** Inbox replies now follow an explicit `pending → sent | failed | unknown` lifecycle. The token is reserved with the RFC 822 Message-ID before `sendMessage`; success sets `sent`; auth/429/sender-4xx set `failed` (released for a same-token retry); an ambiguous send that cannot be confirmed from the thread or the RFC 822 search sets `unknown` and returns `409 reply_unknown` with copy telling the user to check the conversation, rather than reporting a false failure that invited a duplicate. `pending`/`unknown` tokens re-reconcile on a retry. Migration `20261119130000_manual_reply_reconcile.sql` adds `rfc822_message_id` and the status check (applied 2026-11-19); `sent_at` is set only on sent.
- **Fixed:** The composer parses an accepted 200 in its own try, remounts the editor after a send so undo cannot resend the body, and the displayed recipient follows the same anchor/Reply-To/fallback rules as the send. The opt-out matcher covers sentence-final “please stop”, bare stop lines in the own text, contractions, and “opt me out” while not scanning the quoted body for “unsubscribe”. Also fixed single-pass entity decoding, duplicate optimistic messages, the “Re:” subject, the 50k body cap, no-reply anchors, and the docs’ stale uncommitted/four-tab/no-migration claims.
- **Why:** the third `/review-branch` round found the unreconciled-ambiguous failure state, the pending-token dead end, the undo-resend path, opt-out misses, and stale docs.
- **Where:** `lib/inbox/{reply-service,reply,reply-text}.ts`, `components/inbox/{reply-composer,inbox-workspace}.tsx`, `lib/supabase/inbox.ts`, `lib/poll/optout-text.ts`, `lib/supabase/pg-errors.ts`, `lib/api/error-copy.ts`, `supabase/migrations/20261119130000_manual_reply_reconcile.sql`, tests, docs. Typecheck, lint, **933 tests in 65 files**, and build pass. The migration was applied to the linked project on 2026-11-19.

## 2026-11-19 — Fix the second M6 Inbox review round

- **Fixed:** A 200 reply response is parsed in its own `try`; a truncated or non-JSON body now clears the draft and refetches instead of falling into the generic error and keeping a draft that was already sent.
- **Added:** A browser-generated `client_token` idempotency key on `manual_replies` (migration `20261119120000_manual_reply_client_token.sql`, nullable column plus a unique partial index). The token is reserved as a `pending` row immediately before `sendMessage`, so a repeated POST returns the recorded sent result, a definite failure can retry with the same token, an unconfirmed send returns `409 reply_unknown` and is never blindly resent, and a concurrent submission cannot both send. The third-round entry above supersedes the original failed-token behavior. One token is kept per draft across edits; a confirmed send or Start over rotates it.
- **Changed:** An ambiguous Gmail failure now reconciles from the thread (`getThreadMetadata`, which is not subject to search-index lag) and only then falls back to `findMessageByRfc822Id`.
- **Fixed:** The reply anchor falls back to `From` when `Reply-To` is empty or malformed; the bare-“stop” matcher splits a quote that starts at position 0 and recognizes a bottom-posted bare “stop” without scanning the quoted body for “unsubscribe”; `replyHtmlToText` decodes link text once; the Inbox’s displayed recipient follows the same machine/auto skip as the send.
- **Added:** `lib/inbox/reply-service.test.ts` covering suppression, auth/pause, idempotent sent/failed tokens, definite and ambiguous failures, thread/search reconciliation, and post-send bookkeeping.
- **Fixed:** The remaining “four tabs”/`/steps` claims in `CLAUDE.md` and the Inbox reference doc; both now describe the three-tab detail.
- **Why:** a second `/review-branch` pass found the 200-parse path, search-index reconciliation, and no browser-to-API idempotency still allowed a duplicate send, plus the anchor and quote edge cases.
- **Where:** `components/inbox/reply-composer.tsx`, `lib/inbox/{reply-service,reply,reply-text,schema}.ts`, `lib/poll/optout-text.ts`, `lib/supabase/{inbox,poll,pg-errors}.ts`, `lib/api/error-copy.ts`, `supabase/migrations/20261119120000_manual_reply_client_token.sql`, tests, and docs. Typecheck, lint, **933 tests in 65 files**, and build pass. The migration was applied to the linked project on 2026-11-19 (`npx supabase db push --remote --yes`); the fixes were committed at `6db67ba`.

## 2026-11-19 — Fix the M6 Inbox review findings

- **Fixed:** Inbox replies now check the suppression list on the resolved recipient (email or domain) immediately before sending; a suppressed address returns `409 recipient_suppressed` instead of being emailed. Replying to a contact who merely replied remains allowed.
- **Fixed:** A timeout, dropped response, or 5xx from Gmail is reconciled by the RFC 822 Message-ID (`findMessageByRfc822Id`) before the reply is reported failed. If Gmail accepted it, the reply is recorded sent and returned as success, so the composer cannot invite a duplicate. A revoked token pauses the mailbox and returns `mailbox_not_active`; a missing thread returns 404 and other open failures return `502 thread_open_failed`.
- **Changed:** The reply's plain-text alternative now comes from `lib/inbox/reply-text.ts` and keeps paragraph/list breaks, link URLs, and image URLs instead of collapsing to a run-on line. The anchor prefers `Reply-To` and skips mailer-daemon/postmaster and auto-submitted messages, so a DSN or vacation responder is never the recipient.
- **Fixed:** The bare-“stop” matcher strips Gmail, Apple Mail, day-first, and Outlook quote headers and applies the strip to all three opt-out tests (a quoted footer containing “unsubscribe” no longer suppresses a benign reply); it also accepts “stop, thanks”/“stop please”.
- **Fixed:** `manual_replies` ids for the poll's defense-in-depth own-message check paginate past PostgREST's 1,000-row cap.
- **Fixed:** The engagement route comment and reference doc now describe the engaged-only API it actually returns; stale M6 documentation (text-only MIME, plain-text composer, four-tab detail, FWD stripping, test counts) was corrected.
- **Why:** the `/review-branch` pass found two High issues (suppression bypass, duplicate-reply risk) plus Medium/Low contract, matcher, and documentation gaps.
- **Where:** `lib/inbox/{reply-service,reply,reply-text,schema}.ts`, `components/inbox/{reply-composer,inbox-workspace}.tsx`, `lib/poll/optout-text.ts`, `lib/supabase/{poll,pg-errors}.ts`, `lib/api/error-copy.ts`, `lib/gmail/client.ts`, `app/api/engagement/route.ts`, tests, and the living docs. No migration in this round (the reply-token and reconciliation migrations came later). Typecheck, lint, **879 tests in 63 files**, and build pass; the fixes were committed at `56dc22d`.

## 2026-11-19 — Sequence detail and wizard refinements

- **Changed:** The wizard Preview stage's per-recipient subject/body editors save automatically (700 ms debounce, serialized so the newest draft is the last write, flushed when switching recipients or leaving the stage) instead of requiring Save/Cancel. **Reset to step** remains for an overridden email.
- **Changed:** The sequence detail has three tabs — Overview, Performance, Engagement. Steps moved onto Overview as a simple timeline (Opener/Follow-up labels, the template name when a step has one, and the wait before each step; no message content), and the separate `/sequences/[id]/steps` route was removed. The tab bar wraps instead of scrolling horizontally.
- **Changed:** Open- and reply-rate percentages are colored — 0% red, above 0% and under 50% amber, 50–99.99% Gatherer blue, 100% green — in the detail card and the all-sequences performance summary; counts (sends, enrollments, contacts) stay neutral.
- **Why:** Ben's review of the sequence screens on 2026-11-19.
- **Where:** `components/sequences/wizard/preview-stage.tsx`, `components/sequences/{sequence-tabs,sequence-steps,sequence-performance}.tsx`, `app/(app)/sequences/[id]/(detail)/page.tsx`, `lib/sequences/{format.ts,format.test.ts}`. `readStepContent` and `SequenceStepContent` were removed as dead code.

## 2026-11-19 — Beast Mode easter egg

- **Added:** Three taps on the Gatherer logo (rail, mobile header, or drawer) inside 700 ms flip the app into **Beast Mode**; three more taps revert to normal mode and stop the audio. The whole UI switches to a dark palette with every Gatherer-blue accent replaced by `#FF5F1F`, including the logo (an all-orange copy of the lockup) and the browser-tab favicon (swapped while active).
- **Added:** A floating (never full-screen, ≤56rem) muted video pop-up plays 18–38 s of the motivational-speech source, fading to black at the end; it removes itself when the video ends. The “Wins And Losses” audio is trimmed from 22.5 s to the end of the track at full volume from the first frame, with a 3-second fade out over its final seconds; it starts with the pop-up and keeps playing after the pop-up disappears, until the track ends or Beast Mode is toggled off.
- **Changed:** Rendered email bodies (Inbox thread, Steps preview) are inverted while Beast Mode is on — `filter: invert(1)` on the sandboxed frame, images re-inverted inside its own stylesheet, and a link color that is the exact inverse of `#FF5F1F` — so their white backgrounds go dark with the rest of the shell.
- **Why:** a personal easter egg; normal use is untouched — nothing appears until the triple tap, and the theme is applied client-side only.
- **Where:** `components/app-shell/beast-mode.tsx` (`useBeastMode`, `BeastModeProvider`/`useBeastModeActive`, `BeastModeVideo`), wiring in `components/app-shell/{app-shell,left-nav,logo}.tsx`, `components/common/email-body.tsx`, and the `.beast` token palette, utility overrides, and `.beast-invert` in `app/globals.css`. Assets: orange lockup `public/beast/gatherer-logo-beast.png`, favicon `public/beast/icon-beast.png`, video `public/beast/beast-video.mp4` (900 KB, 20 s, no audio track), audio `public/beast/beast-audio.mp3` (3.3 MB, 22.5 s → end of track). The People table's LinkedIn link now uses `text-brand` instead of a hard-coded `#229DC8` so it follows the accent. No migration. Typecheck, lint, 933 tests in 65 files, and build pass; not browser-tested on Ben's request.

## 2026-11-19 — M5 complete; M4 bare-“stop” reply defect found

- **Changed:** Completed M5's production verification. With two leads emailed earlier that day and not active, the sequence wizard showed “2 included · 2 warned · 0 blocked · 1 suppressed”; both warned rows read “Emailed in the last 30 days” and stayed selectable. **M5 is complete.**
- **Changed:** Verified M4's preflight-suppression branch live: a 2-step sequence sent step 1 to `benerickronfeld+m5preflight@gmail.com`, the address was added to suppression from Settings, and on resume preflight cancelled step 2 with `recipient_suppressed` and set the enrollment `stopped`.
- **Found:** The bare “stop” opt-out path is defective. A reply of “stop” was classified as a normal reply because Gmail appends the quoted thread to the snippet (“stop On Thu, … wrote: …”) and `BARE_STOP` in `lib/poll/optout-text.ts` requires the entire text to be “stop”. The enrollment became `replied` (sending stopped) but **no suppression** was added, so a future sequence could email the replier again. The matcher is fixed locally with quote stripping (`QUOTED_REPLY` in `lib/poll/optout-text.ts`) plus new tests; 848 tests, typecheck, and lint pass. Deploy and re-run the stop test; M4 remains in progress until then.
- **Why:** the stop keyword is an opt-out signal, and the never-email-unsubscribed invariant depends on suppressing the sender; the current behavior violates it for the most common Gmail reply shape.
- **Where:** `lib/poll/optout-text.ts`, `lib/gmail/classify.ts`, and the 2026-11-19 production run. The fix was committed at `56dc22d`; no migration. Zero residue: the three test sequences, their rows, three test leads, one suppression entry, and three archived tokens were removed; the minted session was revoked; settings stayed at 120/180s.

## 2026-11-19 — M4/M5 production verification: live 3-step send, stop-on-reply, bounce, opt-out

- **Changed:** Verified M4's live Gmail paths and M5's UI on the deployed app (`main` `bec4660`) with the Playwright MCP. A real 3-step sequence launched from `ben.e.kronfeld@gmail.com` to four test recipients: the control received all three steps (07:55:02Z, 08:07:01Z, 08:11:01Z; both blank-subject follow-ups reused the opener's Gmail thread id); a manual reply detected by the poll at 07:55:01Z set the enrollment `replied` and cancelled its next step; a delivered-footer unsubscribe clicked in a signed-out browser set `stopped`, added suppression, cancelled the next step, and wrote one deduped `unsubscribe` event; a deliberately invalid address produced a DSN classified at 08:05:01Z, setting `bounced`, adding suppression, and cancelling the next step. The 180–240s randomized gap (≈236–244s), proxy-flagged opens, Active → Finished table numbers against `messages`/`events`, pause/resume, locked edits, the re-enrollment block, preview override save/reset, the invalid-token page, unauthenticated 401s, the pixel GIF, and the 375px layout all passed.
- **Why:** the live send/reply/bounce and 3-step send were the last M4/M5 production evidence; M5 is now production-verified for its live paths.
- **Where:** production `https://gatherer-umber.vercel.app` at `main` `bec4660`; no app code, schema, or migration changed. Not live-induced and still unit-tested: the 429/5xx retry, the revoked-token pause, and the suppressed-recipient preflight branch. The 30-day warned audience bucket remains locally verified (2026-11-16), and M4 remains in progress on those unit-tested paths. Zero residue: the test sequence, its messages/enrollments/events, the two run-created leads, the two suppression entries, and the six archived tokens were removed; the minted session was revoked; settings were restored to 120/180s.

## 2026-11-19 — M6: Inbox and Engagement

- **Added:** The Inbox replaces its placeholder with a two-pane view: inbound replies (sender, sequence, relative time) filtered by sequence on the left, the live Gmail conversation on the right with a rich-text Reply composer underneath (the shared TipTap editor with the subject row and attribute inserter hidden; bold, italic, underline, lists, links, image/PDF uploads; the reply is sent as HTML with a plain-text alternative). Replies send from the mailbox that sent the original, into the same Gmail thread, with `threadId`, `In-Reply-To`, `References` and a single `Re: ` subject, and are recorded in `manual_replies`. They carry no tracking pixel, no opt-out footer, no daily-cap cost, and never touch `messages` or `enrollments`.
- **Added:** `lib/gmail/client.ts` `getThread` (`threads.get?format=full`) and the pure `lib/gmail/body.ts` MIME walk (first `text/html`, else `text/plain`). Email HTML renders in an `<iframe srcdoc>` with `sandbox="allow-same-origin allow-popups"` (never `allow-scripts`) and a `default-src 'none'` CSP, so remote images and scripts never load; a regex pass strips handlers and remote `src` as defence in depth.
- **Changed:** The sequence detail page has three tabs — **Overview** (sender mailbox, sending days, window, timezone, audience lists, current state, opt-out line, and a simple step timeline with the step label, template name, wait, and an email preview through the shared sandboxed `EmailBody`), **Performance** (nine stats: scheduled, sent, opened, open rate, sent to, replied, reply rate, active and total enrollments), and **Engagement**. Each tab is a real route (`/sequences/[id]`, `/performance`, `/engagement`) under a shared header; the “steps and settings are locked after launch” line is gone, replaced by the tab bar. The draft editor stays outside the tab group.
- **Added:** The Engagement tab lists **every** contact in the sequence — `Replied` (emerald), `Opened` (brand blue, `×N` when above one; proxy opens on tooltip), or `Not engaged` (gray) — with relative last activity, sorted replied → opened → none. It joins each enrollment to its `open`/`reply` events, so a contact with no activity still appears. There is no standalone Engagement page or nav item.
- **Added:** Owner-gated `GET /api/inbox`, `GET|POST /api/inbox/threads/:threadId[/reply]`, and `GET /api/engagement`; a `SequenceFilter` (URL parameter, server-side query) for the Inbox; `components/ui/textarea.tsx`; `lib/format/relative-time.ts`.
- **Changed:** `getPollContext` also adds `manual_replies.gmail_message_id` (last 60 days) to `ownMessageIds`, so a reply sent from the Inbox can never be classified as inbound even if the `SENT` label is missing. `DataError` gains `thread_not_found` (404) and `reply_send_failed` (502).
- **Fixed:** In `sendReply`, only the Gmail send counts as failure. A `manual_replies` insert that fails after Gmail has accepted the message is logged and swallowed, so the composer cannot report a failed send and invite a duplicate reply.
- **Why:** Replies already stopped sequences and opens were already recorded; there was no way to read or answer them inside Gatherer. This is the M6 surface Ben uses daily.
- **Where:** `lib/gmail/{client,body}.ts`, `lib/inbox/**`, `lib/engagement/**`, `lib/supabase/{inbox,engagement,poll,pg-errors}.ts`, `app/api/{inbox,engagement}/**`, `app/(app)/sequences/inbox/**`, `app/(app)/sequences/[id]/(detail)/**`, `components/inbox/**`, `components/common/email-body.tsx`, `components/sequences/{sequence-header,sequence-tabs,sequence-steps,sequence-engagement,sequence-filter}.tsx`, `components/app-shell/nav-config.ts`, `components/ui/textarea.tsx`, `lib/format/relative-time.ts`, `lib/supabase/sequences.ts` (`listSequenceOptions`, `readStepContent`), `lib/supabase/engagement.ts` (`listSequenceContacts`), `lib/engagement/{aggregate,contacts.test}.ts`, `lib/api/error-copy.ts`. No migration: the existing `events(type, occurred_at desc)` and `events(enrollment_id, occurred_at desc)` indexes cover the reads. 859 tests in 62 files; not deployed or production-verified.

## 2026-11-19 — Added `/production-verification`

- **Added:** `.claude/commands/production-verification.md`. The command picks the newest merged milestone that is not yet production-verified, or the oldest merged milestone still needing production evidence, and tests it on the deployed Vercel app with the Playwright MCP. It authenticates through the owner session, classifies each milestone criterion as safe, live-send, time-based, or external, records PASS / FAIL / DEFERRED, and cleans up every fixture it created with zero residue.
- **Changed:** A passing run records the evidence in `project_status.md` (criteria rows, milestone status, snapshot, next actions), `changelog.md`, and `CLAUDE.md` through the `/change-docs` workflow. A failed run leaves the docs untouched. A milestone is never marked Complete while any criterion is deferred.
- **Why:** "Done" means verified on the deployed app, and the prior production runs were ad hoc. This gives one repeatable, safe procedure that cannot send email, touch secrets, alter real records, or reconnect a mailbox without explicit opt-in.
- **Where:** `.claude/commands/production-verification.md`; the slash-command table in `Core Documentation/CLAUDE.md` and the tooling list in `project_status.md`. Run `/reload-skills` so the current session sees the command. No app code, schema, or migration changed.

## 2026-11-19 — LinkedIn import becomes its own Import lead / Import company action

- **Changed:** The LinkedIn prefill feature is now defined as a separate **Import lead** / **Import company** action on the People and Companies pages, instead of an **Auto-fill** button inside the Add lead / Add company dialogs. The import dialog takes one LinkedIn URL, runs the same one-search Tavily + grounded DeepSeek extraction (plus the Hunter email lookup for people), then opens the corresponding Add form prefilled for review. The list selection and every field stay editable, and nothing is saved until the explicit Add click. Manual Add entry is unchanged.
- **Why:** Ben wants importing a LinkedIn profile or company to be its own entry point rather than a control inside the Add dialog.
- **Where:** spec §1.5 (People, Companies), §1.6 M7 (now "Finder and LinkedIn import"), §2.4 (`POST /api/leads/import` and `POST /api/companies/import`, replacing the `/autofill` paths), §2.6–§2.9; milestone labels in `README.md`, `architecture.md`, `project_status.md`, and `CLAUDE.md`. Docs only — no code, schema, or migration change.

## 2026-11-19 — Merged the delete actions, preview editing, and review-workflow split into `main`

- **Changed:** `split-code-review-from-git-main-2026-11-19-020353` was merged with `--no-ff` at `b4ebb5b`. It brings sequence deletion in any status (with delivered opt-out tokens archived in `optout_tokens`), lead deletion unless in a draft or active sequence, inline per-recipient editing in the wizard Preview stage, and the workflow split: `/git-main` no longer runs a reviewer, and `/review-branch` is the standalone read-only review.
- **Why:** the branch passed the mandatory reviewer pass on the feature work (no blockers, no High) before the workflow split was committed; the split itself is command-and-docs only.
- **Where:** `main` at `b4ebb5b`. Migrations `20261119020000`, `20261119100000`, and `20261119110000` are applied to the linked project. Lint, typecheck, **731 tests in 56 files**, and build pass. The branches `split-code-review-from-git-main-2026-11-19-020353` and `m5-delete-actions-and-preview-2026-11-19-011253` are kept. **Not deployed and not production-verified**; the live 3-step send remains the M4/M5 sign-off.

## 2026-11-19 — Split the code review out of `/git-main`

- **Changed:** `/git-main` no longer spawns the `feature-dev:code-reviewer` subagent. It still reads the branch diff and applies the blocking checklist itself, runs `lint`/`typecheck`/`test`/`build`, and merges only on a clean review, so a run costs one review pass instead of waiting for a second agent.
- **Added:** `/review-branch` (`.claude/commands/review-branch.md`) is the standalone, read-only reviewer. It reviews the named branch, the checked-out branch, or the newest unmerged branch against `origin/main`, combines its own reading with a `feature-dev:code-reviewer` pass, and reports findings by severity with `file:line`. It never stages, commits, merges, or edits.
- **Why:** Ben asked that the reviewer not run again inside every `/git-main` attempt.
- **Where:** `.claude/commands/git-main.md`, `.claude/commands/review-branch.md`, and the slash-command table in `Core Documentation/CLAUDE.md`. After adding the command, run `/reload-skills` so the session sees it.

## 2026-11-19 — Edit preview emails in place

- **Changed:** In the wizard's Preview stage, each step card is now an editable email composer. Clicking the subject line or the body edits that recipient's message directly, so the **Edit for {first name}** button is gone. **Save** appears once the draft differs from the rendered email, **Cancel** discards the draft, and **Reset to step** still removes the override. The **Edited for {name}**, unresolved-attribute, and template/custom badges remain.
- **Changed:** The sandboxed iframe preview and its font collection were removed. The composer shows the same rendered subject and HTML body (attributes already resolved for the selected lead). An emptied body is saved as null and falls back to the step body; an untouched inherited subject still saves as null so a subjectless follow-up keeps replying in-thread.
- **Why:** Ben asked for editing to start by clicking the subject or body rather than pressing a separate edit button.
- **Where:** `components/sequences/wizard/preview-stage.tsx`; removed `lib/sequences/preview-document.ts` and `lib/sequences/preview-document.test.ts`. Typecheck, lint, **731 tests in 56 files**, and build pass; not browser- or production-verified.

## 2026-11-19 — Deleting a lead depends on sequence status, not on having been enrolled

- **Changed:** A contact in the People table can be deleted unless it is in a draft or active sequence. Previously any `enrollments` row blocked the delete — including one in a sequence that finished — because `enrollments.lead_id` was `NOT NULL` with no `ON DELETE` action, so the foreign key refused the delete.
- **Changed:** `enrollments.lead_id` is now nullable with `on delete set null`, and a `BEFORE DELETE` trigger (`guard_lead_delete`) refuses the delete only while the lead has an enrollment in a non-completed sequence, or is still in a non-completed sequence's saved audience snapshot (`sequences.audience_lead_ids` — a draft whose audience keeps a deleted id could not launch, since the wizard cannot deselect it). A completed sequence's enrollment, messages, and events survive with `lead_id` cleared, so its sent/reply/open metrics do not change.
- **Changed:** The refusal is reported as the existing `lead_in_enrollments` 409, with copy updated in the single-delete route, the friendly error map, and the bulk-delete result line: "This lead is in a draft or active sequence and cannot be deleted."
- **Where:** `supabase/migrations/20261119100000_lead_delete_when_sequences_finished.sql` (**applied to the linked project on 2026-11-19**; behavior verified there in a rolled-back transaction), `lib/supabase/pg-errors.ts` (`isLeadDeleteBlocked`), `lib/supabase/leads.ts` (`deleteLead`), `app/api/leads/[id]/route.ts`, `lib/api/error-copy.ts`, `components/leads/leads-workspace.tsx`, and tests in `lib/supabase/pg-errors.test.ts` / `lib/api/error-copy.test.ts`.

## 2026-11-19 — Keep unsubscribe links working after a sequence is deleted

- **Fixed:** Deleting a sequence removes the `messages` rows that back its delivered `/u/<token>` links, so a recipient clicking Unsubscribe afterwards saw an invalid-link page and was never suppressed — breaking the "never email someone who unsubscribed" invariant if that contact was later re-enrolled. `delete_sequence()` now archives the token and recipient of every sent message into the new owner-selectable `optout_tokens` table before deleting the rows; `getOptOutTarget` prefers the live message and falls back to the archive, which adds suppression and records one deduplicated `unsubscribe` event (`source_message_id = optout:token:<token>`). There is no enrollment left to stop in that case. Migration `20261119110000_optout_token_fallback.sql` (table + `delete_sequence` replacement), **applied to the linked project on 2026-11-19**.
- **Fixed:** In the wizard Preview stage, **Reset to step** then typing before the refetch returned could snap the composer back to the stale pre-reset render and lose the typed text; a draft-change flag now cancels the pending adoption, so typing after the reset survives.
- **Fixed:** Deleting from the detail page now calls `router.refresh()` after navigating, so the 30-second dynamic route cache cannot show the deleted row.
- **Why:** found by the mandatory `/git-main` reviewer, which blocked the merge on the unsubscribe-link break.
- **Where:** `supabase/migrations/20261119110000_optout_token_fallback.sql`, `lib/supabase/optout.ts`, `components/sequences/wizard/preview-stage.tsx`, `components/sequences/sequence-detail.tsx`. Typecheck, lint, and **731 tests in 56 files** pass. A seeded check on the linked project passed 6/6 with zero residue: a sent message's token was archived on deletion, the archived `/u/<token>` page rendered the recipient's address instead of "not valid", and an unknown token still read invalid.

## 2026-11-19 — Delete a sequence in any status

- **Added:** The all-sequences actions menu and the detail page offer **Delete** for drafts, active (running or paused), and finished sequences. Deleting an active sequence pauses it and removes it with its enrollments, messages, events, per-recipient overrides, and steps in one transaction; the confirmation says what will be lost. A claimed send in flight is refused with `sequence_send_in_flight` (409, "This sequence is sending an email right now. Try again in a minute.").
- **Why:** Ben asked for a delete action; previously only drafts could be deleted, so a stopped or finished sequence could not be removed at all.
- **Where:** `supabase/migrations/20261119020000_delete_sequence.sql` (service-role-only `delete_sequence()`, **applied to the linked project on 2026-11-19**), `lib/supabase/sequences.ts` (`deleteSequence` replaces `deleteDraftSequence`), `app/api/sequences/[id]/route.ts`, `lib/sequences/delete.ts` (confirmation copy), `components/sequences/{sequence-columns,sequences-workspace,sequence-detail}.tsx`, and the error-code plumbing (`sequence_send_in_flight`). Typecheck, lint, **731 tests in 56 files**, and build pass. A seeded database check on the linked project passed 12/12: the in-flight refusal (`sequence_send_in_flight`, sequence survives), the full active-sequence delete (sequence, steps, enrollments, overrides, messages, and events gone), `sequence_not_found` on a missing id, and draft deletion — with zero residue. The UI change is not yet browser-verified.

## 2026-11-19 — Merged M5 (Sequences UI) into `main`

- **Changed:** `milestone-5-sequences-ui-2026-11-16-001056` (tip `95bc5b6`, eight commits ahead of `main` at `3bfdb72`) was merged with `--no-ff` at `a7fd6a9`. The merge brings the all-sequences table, the four-stage wizard, the detail and draft-edit pages, the public opt-out page, company tag colors, optional template subjects, drag-and-drop ordering, and every pre-merge review fix, including the atomic step replace and the save-id idempotency key (migrations through `20261119010000_step_save_idempotency.sql`, already applied to the linked project).
- **Why:** the mandatory `/git-main` reviewer pass returned no blockers and no High findings, and the four latest fixes were confirmed against the code.
- **Where:** `main` at `a7fd6a9`. Lint, typecheck, **731 tests in 56 files**, and build passed on the branch before the merge. The branch is kept locally and on `origin`. **Not deployed and not production-verified**; the deployed-app checks and the live 3-step send sign-off remain.

## 2026-11-19 — Idempotent step saves keyed by a save id

- **Fixed:** `replace_sequence_steps()` now accepts `p_step_save_id uuid` and records it in the new nullable `sequences.last_step_save_id`; the override remap runs only when the incoming save id differs from the stored one (and the step count still matches the stale-snapshot guard). This closes the count-only guard's false positive: a remove-one/add-one edit keeps the step count equal, so a retried save — a lost response, or the post-commit `readSteps` failing — previously re-ran the remap and shifted the overrides twice. The wizard generates one id per batch of unsaved edits, reuses it on retries, and replaces it after a successful save. Migration `20261119010000_step_save_idempotency.sql`, **applied to the linked project on 2026-11-19**.
- **Fixed:** A failed steps save now freezes its payload. The Email-content controls lock (mode buttons, template picker, day inputs, Remove, Add follow-up, and both composers), the footer button becomes **Retry save**, and the retry re-sends exactly the same steps, removals, count, and save id. This closes the residual lifecycle gap: if a save committed but its response was lost, further edits could previously extend the removal list under the same id and be silently skipped on retry, leaving an override on the wrong step.
- **Changed:** The steps PUT returns the saved step count instead of re-reading the rows, removing the only post-commit server failure path. The schema now requires `step_save_id` whenever `removed_positions` is non-empty (fail closed for stale clients). A repeated opt-out on an already-stopped/completed enrollment re-cancels its remaining scheduled messages (idempotent), so a retry after a partial failure clears them.
- **Fixed:** A template step whose body override is emptied no longer saves a contentless body. TipTap serializes an empty editor as `<p></p>`, which passed the step schema and RPC for template steps and then failed every send at render time with `empty_body`, stopping the enrollment. The content stage now stores an emptied template body as null (falling back to the template), and `sequenceStepInputSchema` rejects a template step whose present body override has no visible text or image.
- **Fixed:** After an unknown step-save outcome (any status other than the definite 400/401/403/404/409 rejections), the stage stays locked; a 408 or proxy error no longer unlocks and regenerates the save id. A backward stage-tab click is ignored while an audience/content/launch request is pending, so a successful save cannot yank the user out of a stage they navigated to.
- **Changed:** Corrected the retry claim in the atomic step-replacement note: the step count is a stale-tab guard; the save id is the idempotency key.
- **Why:** the final pre-merge review showed a count comparison cannot distinguish "already applied" from a different snapshot with the same length, that a retried, mutated payload could reuse the id, and that an emptied template body could kill a sequence at send time.
- **Where:** `supabase/migrations/20261119010000_step_save_idempotency.sql`, `lib/supabase/{sequences,optout,templates}.ts`, `lib/sequences/schema.ts`, `app/api/sequences/[id]/steps/route.ts`, `components/sequences/wizard/{sequence-wizard,content-stage}.tsx`, `components/templates/template-composer.tsx`, and `lib/sequences/schema.test.ts`. Typecheck, lint, **731 tests in 56 files**, and build pass. Verified in the browser by intercepting a steps PUT so the server committed but the client saw a 500: the Content stage locked, and Retry save re-sent the same payload; the surviving override stayed on its correct step with no second remap. The steps API returns 400 for a template body override of `<p></p>` and 200 for one with visible text.

## 2026-11-19 — Atomic step replacement and a longer override subject

- **Fixed:** Step replacement and per-recipient override remapping now run in one transaction. `replace_sequence_steps()` gained `p_removed_positions` and `p_step_count_before`; it swaps the steps, calls `remap_sequence_step_overrides()` only when the current step count still matches, and deletes overrides past the new end. This closes the window where a failed remap left the steps saved while the retry guard skipped recovery, which could leave an override attached to the wrong step. The `(uuid, jsonb)` overload is dropped; the new signature keeps the same service-role-only access. Migration `20261119000000_atomic_step_replace.sql`, **applied to the linked project on 2026-11-19**.
- **Fixed:** A per-recipient override subject may now be up to 250 characters (`OVERRIDE_SUBJECT_MAX`), matching the renderer's cap, so an inherited rendered subject longer than 200 can be saved. The preview editor's composer uses the same limit.
- **Why:** the second pre-merge review found the remap was not atomic with the step replace and that a valid inherited subject could be rejected by the 200-character override cap.
- **Where:** `lib/supabase/sequences.ts`, `lib/sequences/schema.ts`, `components/templates/template-composer.tsx`, `components/sequences/wizard/preview-stage.tsx`, migration `20261119000000_atomic_step_replace.sql`, and `lib/sequences/recipient-override-schema.test.ts`. Typecheck, lint, **728 tests in 56 files**, and build pass; the atomic path was verified through the steps API (a middle-step removal moved the surviving override, and a retried save did not shift it again) and the 250/251-character boundary through the overrides API.

## 2026-11-18 — Review fixes: preview edits, overrides, and launch guards

- **Fixed:** In the wizard's Preview stage, each card is now keyed by recipient + step. Previously the card was keyed only by step, so switching the active recipient while an edit was open kept the old draft; saving then wrote that draft against the newly selected lead, giving one recipient another's personalized subject/body. Switching recipients now remounts the card and discards an unsaved edit.
- **Fixed:** Removing a middle follow-up no longer leaves per-recipient overrides on the wrong step. The wizard tracks its step removals and sends `removed_positions` with `step_count_before` on the steps PUT; `replaceSequenceSteps` calls the service-role-only `remap_sequence_step_overrides()` before the trailing cleanup, deleting the removed step's overrides and shifting each surviving override down with its step. The saved-count check is a stale-tab guard; the later save-id migration (`20261119010000`) makes retries idempotent.
- **Fixed:** Editing a blank-subject follow-up in Preview no longer turns the reply into a new thread. The preview payloads carry `has_subject_source`, and `overrideSubjectForSave` stores an untouched inherited subject as null; a subject the user actually writes still starts a new thread by choice.
- **Fixed:** The opener's subject is checked server-side (`assertOpenerSubject`) on both step save and launch, so a step-0 template whose subject is missing or was cleared later fails with `invalid_steps` (400) instead of every send failing and stopping enrollments.
- **Fixed:** A reconciled ambiguous send can persist a blank rendered subject; a later threaded follow-up now falls back to the newest non-blank subject in the enrollment (`getLatestSentSubjectWithText`) instead of failing as `thread_anchor_missing`.
- **Fixed:** `launch_sequence()` raises `no_eligible_leads` and rolls back when every requested lead was skipped as already active, instead of activating a sequence with zero enrollments and no edit/delete path.
- **Fixed:** `DELETE /api/sequences/:id/overrides` rejects a missing `step_position` (it was coerced to 0 and deleted the opener's override); a partial window PATCH is validated against the stored row and returns 400 instead of a check-constraint 500; the public opt-out page catches lookup failures and has an error boundary; `/sequences` gained loading and error boundaries.
- **Applied:** `20261118240000_settings_send_window.sql`, `20261118250000_remap_step_overrides.sql`, and `20261118260000_launch_requires_enrollments.sql` to the linked project on 2026-11-18.
- **Where:** `components/sequences/wizard/{preview-stage,sequence-wizard}.tsx`, `lib/sequences/{schema,types,overrides}.ts`, `lib/supabase/{sequences,messages}.ts`, `lib/engine/send.ts`, `app/api/sequences/[id]/{route,steps,overrides,preview}/route.ts`, `app/u/[token]/{page,error}.tsx`, `app/(app)/sequences/{loading,error}.tsx`, and the three migrations. Typecheck, lint, **727 tests in 56 files**, and build pass; the remap and the launch guard were verified against throwaway data and the RPC, and every affected page returns 200. An authenticated Playwright run against a production build (2026-11-19) also exercised the sequences table and status colors, blank-subject template create/list/edit with no Cancel, the tag color menu, the wizard (subjectless opener blocked; subjectless follow-ups preview with inherited subjects), switching recipients mid-edit (the draft is discarded), an untouched inherited subject saved as null, middle-step removal remapping an override from position 2 to 1, the three 400 guards, and the opt-out page.

## 2026-11-18 — Settings default send window and setting descriptions

- **Added:** Settings > Defaults gains a sending-window section — ISO weekday checkboxes, start time, and end time — that becomes the prefill for wizard stage 4 on a new sequence; an existing sequence keeps its own window. Migration `20261118240000_settings_send_window.sql` adds `settings.default_window_days` (default `{1,2,3,4,5}`), `default_window_start` (09:00), and `default_window_end` (17:00) with non-empty/1–7 day and start-before-end checks; **applied to the linked project on 2026-11-18**.
- **Changed:** Every setting on the Defaults form shows a one-line description between its name and its control (timezone, days, start, end, default daily cap, minimum and maximum gap).
- **Changed:** The time-of-day and window-day validators moved into `lib/settings/schema.ts` (`WINDOW_DAYS`, `timeOfDaySchema`, `windowDaysSchema`, `isTimeOrderValid`) and `lib/sequences/schema.ts` imports them, so Settings and sequences share one rule.
- **Why:** Ben asked for the wizard's email-sequencing timeframe to have a Settings default and for descriptor lines under each setting.
- **Where:** `lib/settings/schema.ts` + test, `lib/sequences/schema.ts`, `lib/supabase/settings.ts`, `app/api/settings/route.ts`, `components/settings/defaults-form.tsx`, `components/sequences/wizard/sequence-wizard.tsx`, `app/(app)/sequences/new/page.tsx`, `app/(app)/sequences/[id]/edit/page.tsx`, and the new migration. Typecheck, lint, **720 tests in 56 files**, and build pass; no browser run.

## 2026-11-18 — Template editor drops the Cancel button

- **Changed:** The template editor's header no longer has a **Cancel** button. The back arrow in the upper-left already returns to the Templates list, so the two controls were redundant; Delete (edit mode) and Save remain.
- **Why:** Ben: Cancel duplicates the back arrow.
- **Where:** `components/templates/template-editor.tsx`. No API, schema, or migration change. Typecheck, lint, and the full test suite pass; the edit page was checked to render Save/Delete and no Cancel.

## 2026-11-18 — Templates may omit the subject

- **Changed:** The template editor no longer requires a subject. A blank subject is stored as NULL, and a template without one is meant for follow-up steps that reply in the previous email's thread — the send path already treats a blank subject exactly like a blank custom follow-up (reuses the anchor's rendered subject and Gmail thread). When present, the subject still has to be a single line under 200 characters. `20261118220000_templates_optional_subject.sql` drops the `NOT NULL` and adds a `btrim(subject) <> ''` check; applied to the linked project.
- **Changed:** The Templates list shows the subject under the name as before, and now shows the body's visible text (`templateBodyText`) when the template has no subject (an `—` when the body is image-only). The sequence wizard's template picker labels a subjectless template "— No subject".
- **Changed:** `validateSteps` now takes an optional template-id → subject map: a subjectless template is rejected only as the opener ("The opener needs a subject. Choose a template with a subject or write one."); as a follow-up it is valid, and a written subject override still satisfies the opener.
- **Where:** `lib/templates/{schema,types}.ts`, `lib/supabase/templates.ts`, `lib/sequences/steps.ts`, `components/sequences/wizard/{sequence-wizard,content-stage}.tsx`, `components/templates/templates-workspace.tsx`, migration `20261118220000_templates_optional_subject.sql`, and `lib/templates/schema.test.ts` / `lib/sequences/steps.test.ts`. Typecheck, lint, build, and **718 tests in 56 files** pass locally; a blank-subject template was created, seen on the list with its body text, and deleted through the API.

## 2026-11-18 — People/Companies tabs size to their labels

- **Changed:** The Leads People/Companies segmented control now sizes each tab to its label plus the same 10px side padding, so the Companies rectangle is wider than People's instead of both being equal halves. The white pill is measured from the active tab and transitions its position and width over 200ms (`prefers-reduced-motion` disables it); the gray control hugs its tabs.
- **Why:** Ben asked for identical margins around both labels and a wider Companies rectangle to fit its longer word.
- **Where:** `components/app-shell/sub-nav.tsx`. No API, schema, or migration change. Typecheck, lint, the full test suite, and build pass.

## 2026-11-18 — Add-form auto-fill specified from LinkedIn

- **Added:** Spec-only product definition for auto-fill in the Add lead and Add company dialogs. Pasting a LinkedIn profile or company URL and clicking **Auto-fill** runs one Tavily search seeded by that URL plus a grounded DeepSeek extraction to fill the dialog's remaining fields (lead: full name, company, job title; company: name, website, location, size). The lead form also calls the Hunter Email Finder with the extracted name and company (domain when known) and prefills the email only for `valid`/`accept_all`, showing the status. Nothing is saved without the explicit Add click, ungrounded fields stay blank, and LinkedIn is never fetched or scraped.
- **Why:** Ben asked whether auto-fill was in the product specs; it was not.
- **Where:** spec §1.5 (People and Companies), §1.6 M7 (now "Finder and add-form auto-fill"), §2.4 (`POST /api/leads/autofill`, `POST /api/companies/autofill`), §2.6, §2.7, §2.8, §2.9; milestone labels in README, `architecture.md`, and `project_status.md`. No code or schema change.

## 2026-11-18 — Company tag colors

- **Added:** Company tags are color-coded with the folder/list rainbow palette. A stored `tags.color` wins and null falls back to the same deterministic id-hash color folders use, so every tag renders a stable color without a write. Badge classes are static strings in `lib/tags/color.ts`, and applied badges appear in the table cell, the popover, and the suggestion list (as a dot). Migration `20261118210000_tag_colors_and_lead_tags.sql` adds nullable `tags.color` with a palette check; it is applied to the linked project.
- **Added:** Each applied tag in the editor has a "…" menu that opens the color list — Automatic plus the eleven palette entries. Picking one sends `PATCH /api/tags/:id` `{ color }` and refreshes; "Automatic" sends null. The menu mirrors the sidebar folder color picker.
- **Removed:** A People tags column was added the same day and then removed at Ben's request, together with the lead-tag API and lead-row tag hydration. The migration's `lead_tags` table remains in the database but is unused; no code reads or writes it.
- **Where:** `lib/tags/{types,color,schema}.ts`, `lib/supabase/{tags,companies}.ts`, `app/api/tags/[id]/route.ts`, `components/tags/tags-cell.tsx` (replaces `CompanyTagsCell`), `components/companies/*`, and migration `20261118210000_tag_colors_and_lead_tags.sql`. Tag schemas were consolidated in `lib/tags/schema.ts` with re-exports from `lib/companies/schema.ts`. Typecheck, lint, build, and **712 tests in 56 files** pass locally; the color/attach/detach flow was verified against the running app.

## 2026-11-18 — Threaded follow-ups, custom-content restore, and composer uploads

- **Added:** A follow-up step whose custom subject is left blank now replies in the Gmail thread of the enrollment's most recent sent email, reusing that email's rendered subject; it passes the anchor's `thread_id` to `sendMessage` and its RFC 822 Message-ID as `In-Reply-To`/`References`. A follow-up with its own subject, and every opener, still starts a new thread. The decision is the pure `lib/engine/thread.ts` (`hasSubjectSource`, `resolveThreadPlan`); a blank subject with no usable anchor fails the message as `thread_anchor_missing` and stops the enrollment. The wizard shows the placeholder "Leave blank to reply in your most recent email's thread" on custom follow-up steps. Blank subjects are allowed for custom follow-ups in `sequenceStepInputSchema`, `validateSteps`, and `replace_sequence_steps()` (new function-replacement migration `20261118140000_m5_thread_followups.sql`, applied 2026-11-18); the opener and all non-custom steps still require a subject, and the preview reuses each lead's previous rendered subject.
- **Fixed:** Switching a step from Custom to Template and back to Custom no longer leaves the template's subject/body in the composer. `lib/sequences/step-mode-memory.ts` remembers each step's own custom content in a client-only ref (aligned on add/remove) and restores it; edits made while in template mode never overwrite it.
- **Added:** The composer's image/file dialog can upload from the computer instead of requiring a hosted URL. Images insert inline; PNG, JPEG, GIF, WebP, and PDF up to 10 MB are accepted, and a PDF inserts as a link labeled with its sanitized file name. `POST /api/uploads` is owner-gated, validates metadata, and returns a Supabase signed upload URL for a random path; the browser sends the bytes straight to Storage with the public anon key, so the service-role key never reaches the client and Vercel's request-body cap does not apply. Migration `20261118150000_email_attachments_bucket.sql` creates the public `email-attachments` bucket with the same MIME and size limits (applied 2026-11-18).
- **Why:** Ben asked for blank follow-up subjects to thread (with a placeholder making it apparent), for template text to clear when switching back to Custom, and for uploads from the computer.
- **Where:** `lib/engine/{thread,send}.ts`, `lib/sequences/{schema,steps,step-mode-memory}.ts`, `lib/uploads/{schema,client}.ts`, `app/api/uploads/route.ts`, `app/api/sequences/[id]/preview/route.ts`, `components/sequences/wizard/{content-stage,sequence-wizard}.tsx`, `components/templates/template-composer.tsx`, and the two 2026-11-18 migrations. Typecheck, lint, build, and **703 tests in 54 files** passed locally; both 2026-11-18 migrations are applied to the linked project.

## 2026-11-18 — Status tags follow one lifecycle color language

- **Changed:** Every status/timeline pill now uses the same colors: amber/yellow means not started, Gatherer blue means underway, green means finished. Sequence **Draft** is amber (was gray), **Active** stays brand blue, **Paused** keeps a quieter blue from the same family (was amber), and **Finished** is emerald (was gray); the wizard header's **Draft** pill is amber too. Mailbox **Active** is brand blue (was emerald, since green now means finished), Paused stays amber, Disconnected stays gray. Lead sending status: **Active** brand blue (was black), **Replied** and **Completed** green, and **Not enrolled** / **Bounced** / **Stopped** neutral gray. The all-sequences progression bar fills brand blue while underway and emerald once the sequence is complete.
- **Why:** Ben: lifecycle state should read at a glance — yellow = draft, blue = in progress, green = done.
- **Where:** `components/sequences/sequence-status-badge.tsx`, `components/sequences/sequence-progression.tsx`, `components/sequences/wizard/sequence-wizard.tsx`, `components/settings/status-badge.tsx`, `components/leads/lead-columns.tsx`. No schema, API, or migration change.

## 2026-11-18 — Templates list shows newest first

- **Changed:** `listTemplates()` now orders by `created_at desc nulls last, id desc` instead of `name, id`, so the Templates page (and the wizard's template picker) lists the newest template at the top. Creating a template already redirects to the list with `router.refresh()`, so the new one appears immediately in first position; templates with a null `created_at` sort last.
- **Why:** Ben: a new template should automatically go to the top of the templates page.
- **Where:** `lib/supabase/templates.ts`, `Core Documentation/{CLAUDE.md,architecture.md}`. No schema, API, or migration change.

## 2026-11-18 — One active sequence per contact restored

- **Changed:** Reverted the same-day overlap rule. A contact already in an active sequence is Blocked again in the wizard's Audience stage and cannot be selected; the launch confirmation, its 409 `active_enrollment_conflict` response, and the `confirm_active_enrollment` request field are gone.
- **Added:** `20261118230000_restore_single_active_enrollment.sql` recreates the `one_active_enrollment_per_lead` partial unique index and restores `launch_sequence()` to skip any lead with an active enrollment anywhere (reported in `blocked_lead_ids`). No duplicate active enrollments existed, and it was applied to the linked project on 2026-11-18.
- **Why:** Ben reversed the earlier "let both sequences run" decision.
- **Where:** the restore migration, `lib/sequences/{audience,schema}.ts`, `app/api/sequences/[id]/launch/route.ts`, `components/sequences/wizard/sequence-wizard.tsx`, `lib/api/error-copy.ts`, their tests, spec §1.5/§1.6/§2.3, `architecture.md`, `project_status.md`, and `Core Documentation/CLAUDE.md`.

## 2026-11-18 — Lead heat score planned for a later version

- **Added:** Spec §1.7 records a planned V1 lead heat score: a new People-table column with a 1–10 "how close am I" score drawn as a fire icon that grows with it. The score is dynamic and replies raise it. It is a relationship signal only and never changes sequence eligibility, suppression, or who can be emailed. Starting value, reply weight, decay, whether opens count, manual override, and derived-vs-stored are left as open questions. `project_status.md` lists it as not scheduled and outside M0–M9.
- **Why:** Ben asked to capture the feature now and build it in a later version.
- **Where:** `Core Documentation/gatherer-project-spec.md` §1.7, `Core Documentation/project_status.md`. No code, schema, or migration change.

## 2026-11-18 — Overlapping sequences allowed, with a launch confirmation

- **Changed:** A contact already in an active sequence is no longer blocked from a new sequence's audience. The wizard shows them in the amber Warning group ("Already in an active sequence") and lets them be selected, and Launch asks for confirmation — "N selected contacts are already in an active sequence. They will receive emails from this sequence too." — before anything is enrolled. Confirming re-sends the launch with `confirm_active_enrollment: true`; until then the route answers 409 `active_enrollment_conflict`, checked live so a contact who joined a sequence after the wizard loaded still triggers it.
- **Changed:** Migration `20261118200000_parallel_active_enrollments.sql` drops the `one_active_enrollment_per_lead` partial unique index (the M5 `enrollments_lead_id_idx` keeps the lookups covered) and replaces `launch_sequence()` so it enrolls the explicit snapshot even when the lead is active elsewhere, skipping only a duplicate active enrollment in the same sequence. `blocked_lead_ids` now only reports leads that failed to enroll.
- **Consequence (Ben's choice):** a reply stops only the enrollment whose thread it answered, so a contact can reply to one sequence while another keeps sending. Unsubscribe and bounce still add global suppression, which preflight checks before every send, so those stop every sequence for that address. The spec's "a lead cannot be in two active sequences" criterion and the §2.3 unique-index reference were replaced accordingly.
- **Applied:** `20261118200000_parallel_active_enrollments.sql` to the linked project on 2026-11-18, together with `20261118140000_m5_thread_followups.sql`, `20261118150000_email_attachments_bucket.sql`, and `20261118210000_tag_colors_and_lead_tags.sql` (renumbered from a duplicate `20261118140000` version created concurrently). `20261116150000_remove_sequence_category.sql` was applied as well; no migration is pending.
- **Where:** `supabase/migrations/20261118200000_parallel_active_enrollments.sql`, `lib/sequences/{audience,schema}.ts`, `app/api/sequences/[id]/launch/route.ts`, `components/sequences/wizard/sequence-wizard.tsx`, `lib/api/error-copy.ts`, their tests, spec §1.5/§1.6/§2.3, and `Core Documentation/CLAUDE.md`.

## 2026-11-18 — Progression bar fills when a sequence ends early

- **Fixed:** When a contact replies (or bounces, unsubscribes, or is stopped), that enrollment's remaining messages are cancelled and never counted, so the trailing steps have no messages. The all-sequences progression bar filled only segments that had messages, so a finished sequence stopped partway across the line even though the Status column already read Finished. The bar now fills every segment whenever the sequence's `complete` flag is set (every created message sent), while a run that is still in flight keeps its per-section `sent / (sent + scheduled)` fill.
- **Why:** Ben: a reply should move the sequence's progression to the end, not leave it mid-line.
- **Where:** `lib/sequences/progression.ts` (new pure `progressionSegments`), `components/sequences/sequence-progression.tsx`, `lib/sequences/progression.test.ts`. No schema, API, or migration change.

## 2026-11-18 — Drag-and-drop ordering for the sidebar and audience tables

- **Added:** Sidebar reordering for folders and lists. Dragging a folder or list row itself moves folders within their audience and lists within their folder or Unfiled group. The rows reorder live as the pointer crosses them, and a full-opacity copy of the dragged row follows the pointer above the page, so the row itself reads as being carried; the moving row keeps a subtle ring. Rows that shift slide vertically over 200 ms with an ease-out curve, skipped under `prefers-reduced-motion`. There is no handle, icon, or extra control; the sidebar looks exactly as before. Migration `20261118120000_nav_reorder_positions.sql` adds nullable `folders.position` and `lists.position` and the service-role-only `reorder_folders(type, ids)` / `reorder_lists(type, folder_id, ids)` functions, which validate that the submitted ids are exactly the current siblings and write `0..n-1` under a row lock. `POST /api/folders/reorder` and `POST /api/lists/reorder` expose them. `groupListTree` and both repositories order by `position asc nulls last, name asc`, so untouched data keeps its alphabetical order.
- **Added:** Per-list row reordering in the People and Companies tables. Dragging a row itself moves it: the table reorders live while the pointer is down, a full-opacity copy of the row follows the pointer above the page, and rows that shift animate with the same 200 ms vertical slide. No column, handle, or icon is added, so the table looks exactly as before. The client posts `{ moved_id, before_id }` or `{ moved_id, after_id }` to `POST /api/lists/:id/reorder`, which loads the list's full membership order, applies the anchor, and rewrites every position through the service-role-only `reorder_list_members(list_id, member_ids)` RPC. Migration `20261118130000_list_membership_positions.sql` adds nullable `lead_list_members.position` and `company_list_members.position`. Effective order is `position asc nulls last, created_at desc, id desc`, so a list that has never been reordered stays newest-first and new members append. Reordering is disabled while a table search is active.
- **Changed:** `DataTable` gained an optional `rowReorder` prop that makes the existing rows draggable; the sequences table and every caller without it behave exactly as before. New pure helpers `lib/lists/reorder.ts` (`moveIdBefore`, `moveIdAfter`, `idBefore`, `idAfter`) and `mergeRowOrder` in `lib/lists/member-order-schema.ts` are shared by both features, and the workspaces keep an optimistic page order that reverts on a failed write.
- **Changed:** Table text cells now edit on double-click instead of single click. A single click on a lead or company name opens that row's edit dialog, a single click on LinkedIn or Website follows the link, and the other editable cells do nothing on a single click. `EditableCell` gained an `onActivate` hook for the name cells; the row edit dialog remains keyboard-accessible.
- **Why:** Ben asked for drag-and-drop reordering and for double-click-only inline editing.
- **Where:** `components/lists/list-panel.tsx`, `components/common/{data-table,editable-cell}.tsx`, `components/leads/{lead-columns,leads-workspace}.tsx`, `components/companies/{company-columns,companies-workspace}.tsx`, `lib/drag-preview.ts`, `lib/lists/{reorder,tree,types,schema,member-order-schema}.ts`, `lib/supabase/{folders,lists,leads,companies,members-order}.ts`, `app/api/folders/reorder/route.ts`, `app/api/lists/reorder/route.ts`, `app/api/lists/[id]/reorder/route.ts`, and the two 2026-11-18 migrations. Typecheck, lint, the full test suite, and build pass. Both migrations are applied to the linked project; the drag interactions have not been exercised in a browser yet, and touch devices and moving a list between folders are out of scope.

## 2026-11-16 — Removed instructional add-on text from the sequences wizard

- **Removed:** Decorative copy that sat next to buttons and headings in the sequence wizard: "Sends first, as soon as the sequence launches" on the opener, "Choose a list to load its people" in the Audience header, "Unsaved changes" beside Back/Cancel, the "N of 20 steps used" counter under Add follow-up, the Preview stage's descriptive paragraph, and the "Only active mailboxes can send. Manage them in Settings." line when a mailbox is active. The dirty-flag state that fed the unsaved label is gone with it.
- **Why:** Ben asked to remove unnecessary add-on text next to buttons.
- **Where:** `components/sequences/wizard/{sequence-wizard,audience-stage,content-stage,preview-stage,settings-stage}.tsx`. No API, schema, or migration change. Verified with an authenticated browser run (12/12 checks, including that each removed string is absent) through the Audience, Content, and Preview stages.

## 2026-11-16 — Sequence name and category moved into the wizard header

- **Changed:** The wizard header's title line is now the editable sequence name and the line beneath it the editable category, replacing the static "New sequence" / "Untitled draft" text. Both are editable from every stage and still save with the Audience Continue or at launch. The separate **Sequence details** card is gone from the Audience stage, so the people table uses the full width.
- **Changed:** Name and category validation errors now surface under the header fields instead of inside the stage card.
- **Why:** Ben wanted the audience table to have the space and the header text itself to be the editable fields.
- **Where:** `components/sequences/wizard/sequence-wizard.tsx`, `components/sequences/wizard/audience-stage.tsx`. No API, schema, or migration change.

## 2026-11-16 — Categories removed; progression drives a Finished status

- **Removed:** Sequence categories. The wizard header keeps only the name, the detail page drops the category line, the API and repository no longer accept or select it, and the spec's schema, Inbox/Engagement filters, and API notes now filter by sequence instead. Migration `20261116150000_remove_sequence_category.sql` drops the column — **applied on 2026-11-18** after the production push was approved; `createSequence()` no longer writes the legacy NOT NULL column.
- **Changed:** The all-sequences Status is Draft/Active/Finished. A stored `completed` row reads Finished, and so does an active row whose progression bar has reached the end.
- **Changed:** Progression is now per section: each step segment fills by that section's `sent / (sent + scheduled)` share, so the bar reaches the end only when every created message has been sent. A section with no messages stays empty; a step-less sequence shows “—”.
- **Changed:** The wizard uses `max-w-7xl`, and the audience table's name/email/company/title cells truncate with hover titles, so the table fits without horizontal scrolling.
- **Where:** `lib/sequences/{schema,types}.ts`, `lib/supabase/sequences.ts`, `components/sequences/{sequence-columns,sequence-status-badge,sequence-progression}.tsx`, `components/sequences/wizard/{sequence-wizard,audience-stage,audience-columns,wizard-utils}.tsx`, migration `20261116150000_remove_sequence_category.sql`, spec §1.5/§2.3/§2.4. Verified with an authenticated run against a production build; seeded rows removed with zero residue.

## 2026-11-16 — All-sequences table: status merge, progression, icon performance

- **Removed:** The Category column from the All Sequences table. Category remains a sequence field in the wizard and detail page (the Inbox will filter by it).
- **Changed:** Status and Current state merged into one Status column with the three lifecycle states only: Draft, Active, Completed. A paused active sequence reads Active in the table; the detail page keeps the Paused badge and banner.
- **Added:** A **Progression** column with a segmented bar — one segment per email step, filled for each step with at least one sent message. Loader changes count `sequence_steps` positions (before the no-enrollments early return, so unlaunched drafts still show segments) and the distinct positions behind sent messages; a completed sequence always shows a full bar, and a draft with no steps shows “—”. The bar is a `role="progressbar"` with “N of M steps sent”.
- **Changed:** The Performance cell is now four icon/value pairs — scheduled (calendar-clock), sent (send), open rate (mail-open), reply rate (reply) — with tooltips and screen-reader labels replacing the words. The detail page's performance card is unchanged.
- **Changed:** The three-dots column header is now a visible **Actions** title.
- **Where:** `lib/sequences/types.ts`, `lib/supabase/sequences.ts`, `components/sequences/{sequence-columns,sequence-performance,sequence-progression}.tsx`. No API, schema, or migration change. Verified with an authenticated run against seeded draft/active/completed sequences: headers correct, paused active rows read Active, bars showed 2 of 3, 2 of 2, 0 of 2, and “—”, and the icon metrics matched the events (Active 1/2/50%/100%, Completed 0/2/100%/0%); seeded rows removed with zero residue.

## 2026-11-16 — Preview renders in the composer font and edits per recipient

- **Changed:** The wizard's Preview stage now renders each email in the app's font instead of the iframe's default serif. The sandboxed document is built with the resolved `font-family` and the collected `@font-face` rules from the page, so previews read like the Email content composer; block spacing, headings, lists, links, and images get matching styles.
- **Added:** Every step card in Preview has **Edit for {first name}**, opening the email composer prefilled with that recipient's rendered subject and body. Saving stores a per-recipient override; the card then shows an **Edited for {first name}** badge and **Reset to step** removes it. Edits are per step and per recipient, are draft-only, and the preview refetches after each save.
- **Added:** Migration `20261116120000_m5_recipient_overrides.sql` (additive, owner-selectable table `sequence_step_overrides`, RLS, SELECT-only grant) and `20261116140000_m5_recipient_override_claim.sql`, which replaces `claim_due_message()` so a recipient override wins per field over the step's template/override at send time while keeping the any-selected-day predicate.
- **Added:** `app/api/sequences/[id]/overrides/route.ts` (PUT saves one recipient/step override, blank fields fall back; both blank deletes; DELETE removes one), `lib/sequences/{overrides,preview-document}.ts`, preview payload `overridden`, and step-replacement cleanup of overrides for removed positions.
- **Why:** Ben asked for the preview to match the composer font and to edit each recipient's message individually.
- **Where:** `components/sequences/wizard/preview-stage.tsx`, `app/api/sequences/[id]/{preview,overrides}/route.ts`, `lib/{sequences/{schema,types,overrides,preview-document},supabase/sequences}.ts`, the two migrations, and new pure-module tests. Both migrations were applied to the linked project on 2026-11-16 (with the pending weekend-sends migration). Verified by two zero-residue checks: 7/7 claim checks against the linked database (the recipient override wins the subject, a blank body falls back to the template, overrides bind to their own step position, and deletes leave the others), and 7/7 authenticated browser checks against a local production build (the preview iframe's computed font equals the app's, saving an edit shows the badge and renders the new body, the override survives `replace_sequence_steps`, and reset restores the step). `lint`, `typecheck`, `test` (610 tests), and `build` pass.

## 2026-11-16 — Sequence audience uses a list picker and the People table

- **Changed:** The wizard's Audience stage no longer asks for lead lists as checkboxes and then pre-selects every eligible lead for deselection. A **Choose list** popup (grouped by folder, searchable, with member counts) chooses one list; its people then render in the same table shape as `/leads` — avatar/name, email, company, job title, and an Audience column — with the same search, pagination, and row checkboxes. Selection starts empty and only grows on an explicit click.
- **Changed:** Blocked (already in an active sequence) and Suppressed rows show their reason and have disabled checkboxes; Warned rows (emailed in the last 30 days) stay selectable with their amber reason. A per-list count line summarizes included/warned/blocked/suppressed. Switching lists keeps selections made in other lists, so an audience can still span several lists; the visited lists and selected lead ids are persisted on the draft as before.
- **Added:** `components/sequences/wizard/{audience-list-picker,audience-columns}.tsx`; `DataTableSelection.isRowSelectable` in `components/common/data-table.tsx` so the shared table can disable specific rows (and skip them in select-all).
- **Why:** Ben asked to pick a list from a popup and select leads from the familiar table instead of choosing lists and deselecting leads.
- **Where:** `components/sequences/wizard/{audience-stage,audience-list-picker,audience-columns,sequence-wizard,wizard-utils}.tsx`, `components/common/data-table.tsx`. No API, schema, or migration change; `POST /api/sequences/audience` is called per active list. Verified with an authenticated local run: four buckets rendered with disabled rows, selection persisted across list switches, the draft saved both lists and three leads, and edit mode restored them; test data removed with zero residue.

## 2026-11-16 — Sequences can send on weekends

- **Changed:** The sending window now accepts any ISO weekday 1–7, including Saturday and Sunday, in the wizard and the API. The claim RPC no longer hard-codes Monday–Friday; it sends on exactly the days the sequence selects. Next-step scheduling (`nextValidSendTime`) honors weekend days too.
- **Why:** Ben should be able to adjust every sending setting, including weekend sends; the old restriction made the Saturday/Sunday checkboxes permanently disabled.
- **Where:** `lib/sequences/schema.ts`, `lib/engine/time-window.ts`, `components/sequences/wizard/{settings-stage,sequence-wizard}.tsx`, their tests, and migration `20261116130000_allow_weekend_sends.sql`. Spec §1.6 M4, §2.2, §2.3, and §2.9 updated; no table, RLS, or grant changes.

## 2026-11-16 — M9 reliability and failure-proofing milestone defined

- **Added:** **M9. Reliability, observability, and failure-proofing** as a spec milestone between M8 and the demo site, with ten acceptance criteria: tick/poll heartbeats and stale-job warnings; a Settings Health page for jobs, queue state, errors, invariants, mailboxes, and backups; a deduplicated error log with no secrets or email content; periodic safety-invariant checks; independent deduplicated alerts; safe audit-logged recovery that reconciles before requeueing and can never resend; a confirmed backup policy and rehearsed restore; fault-injection tests; a reliability runbook; and a clean week on production.
- **Added:** [`docs/reference/reliability.md`](docs/reference/reliability.md) — the failure model and planned design: `cron_runs`, `app_errors`, and `recovery_actions` tables; heartbeat thresholds (tick 5 min warn / 10 min alert, poll 15/30); the Health page sections; the invariant list; alert transport independent of the failing component (optional owner webhook); recovery safety rules; restore rehearsal; and open decisions.
- **Changed:** MVP acceptance is now **M0–M9**, with M9's clean production week providing the evidence for the MVP soak. Spec §2.8 build order gains step 9, and §2.9 risks gain silent cron/tracking, stalled sequences, and unrecoverable data. `project_status.md`, `architecture.md`, `CLAUDE.md`, `README.md`, and `reference_docs.md` now describe M9 as planned and unbuilt.
- **Why:** Ben uses Gatherer for real networking and wants to know when sequences break or tracking stops instead of discovering it by inspecting logs or the database.
- **Where:** `Core Documentation/gatherer-project-spec.md` §1.6, §2.8, §2.9; `Core Documentation/docs/reference/reliability.md`; `Core Documentation/{project_status,architecture,CLAUDE,reference_docs,changelog}.md`; `README.md`; `.claude/commands/{git-branch,change-docs}.md`. No app code, schema, or migration changed.

## 2026-11-16 — Sequence template steps prefill an editable composer

- **Changed:** In the sequence wizard's Email content stage, choosing a template now fills the subject and body boxes with that template's content. Edits are saved per step as `subject_override`/`body_override` while the step stays linked to its template, so template performance attribution keeps working. A **Reset to template** action clears the overrides, switching a template step to Custom keeps the content already shown, and the Preview stage labels an edited template step **Edited** rather than **Custom**.
- **Why:** Template mode previously showed only a dropdown, so any per-step tweak meant discarding the template link by switching to Custom.
- **Where:** `components/sequences/wizard/{content-stage,preview-stage,sequence-wizard}.tsx`; `lib/sequences/steps.ts` (normalization preserves overrides on template steps instead of clearing them); `lib/sequences/steps.test.ts`.

## 2026-11-16 — M5 Sequences UI, launch, performance, and opt-out implemented

- **Added:** Migration `20261116090000_m5_sequences.sql` (applied to the linked project; additive): `sequences.paused_at`, `audience_list_ids`, and `audience_lead_ids`; enrollments/messages/reply-event indexes; `claim_due_message()` replaced with a `paused_at is null` predicate; and two service-role-only RPCs — `replace_sequence_steps()` (locks the sequence, requires `draft`, validates and swaps all steps in one transaction) and `launch_sequence()` (locks the sequence, requires an active mailbox and step 0, enrolls only leads without an active enrollment, creates one step-0 message per new enrollment, and activates the sequence atomically).
- **Added:** The all-sequences table at `/sequences` with Name, Category, Status, Current state, Created, and Performance (scheduled, sent, open rate, reply rate). `lib/sequences/metrics.ts` aggregates distinct sent messages, opened messages, and replied enrollments; `lib/sequences/state.ts` derives Not started / Next follow-up in N days / Paused / Stalled / Finished. Rows open, edit drafts, pause/resume active sequences, and delete drafts.
- **Added:** The four-stage wizard at `/sequences/new` and `/sequences/[id]/edit`: audience (name, category, lead lists, classified leads), email content (template or custom TipTap step per position, days after previous), preview (per lead × step renders with unresolved-attribute badges), and settings (mailbox, weekdays, window, timezone, opt-out toggle) with Launch. `lib/sequences/audience.ts` buckets leads suppressed → blocked → warned → included; only included and warned are selectable, and the snapshot is persisted on the draft and sent explicitly at launch.
- **Added:** Owner-gated `/api/sequences` (GET/POST), `/api/sequences/audience` (POST), `/api/sequences/:id` (GET/PATCH/DELETE), `/api/sequences/:id/steps` (PUT), `/api/sequences/:id/{launch,preview,pause,resume}` (POST). Draft violations return 409 `sequence_not_draft` with clear copy; product validation errors return 400; preview caps at 25 leads × 10 steps × 150 renders.
- **Added:** The opt-out surface deferred from M4: the wizard's settings toggle persists `sequences.include_optout`; `lib/engine/render.ts` appends an unsubscribe footer to the HTML **and** plain-text parts ahead of the tracking pixel; the public `/u/[token]` page resolves the token to one **sent** message, shows the recipient address, and unsubscribes only on an explicit POST. `lib/supabase/optout.ts` adds suppression (reason `unsubscribe`), records one `unsubscribe` event deduped by `source_message_id = optout:<message id>`, stops the enrollment unless already `stopped`/`completed`, and cancels remaining steps.
- **Changed:** The claim now ignores paused sequences, and preflight re-checks that the sequence is still active and unpaused after a claim, requeuing the row without consuming an attempt. Terminal enrollment writes close their sequence once no active enrollment remains.
- **Fixed during local verification:** audience auto-selection mutated refs inside a React state updater, so Strict Mode's double-invoke reset the default selection to zero — the decision is now made outside the updater; the opt-out action's redirect to the same URL left the confirm state on screen — it now calls `revalidatePath` first; Current state now says “1 day”, not “1 days”. The Settings, Leads, and Companies dialogs also lost redundant helper copy.
- **Verification:** an authenticated local Playwright run exercised the table, all four stages, draft → launch, pause, locked edits, metrics, suppressed classification, invalid tokens, and the full opt-out flow; the test sequence, enrollment, message, event, suppression, template, lead, list, and folder were deleted with zero residue, and the minted session was revoked. Lint, typecheck, **593 tests in 45 files**, and build pass. Not deployed or production-verified; the live 3-step send remains the M4/M5 sign-off.
- **Where:** `lib/sequences/**`, `lib/supabase/{sequences,optout}.ts`, `app/api/sequences/**`, `app/(app)/sequences/**`, `components/sequences/**`, `app/u/[token]/**`, `lib/engine/{render,send,preflight}.ts`, and migration `20261116090000_m5_sequences.sql`.

## 2026-11-15 — M4 verified on production (non-send surface)

- **Verified on production:** with an authenticated Playwright run against the deployed app — **17/17** checks: pixel GIF for a known token with benign fetch → event, proxy UA → `probable_proxy`, owner cookie → no event, unknown token and HEAD → GIF without writes; `/api/cron/tick` 401 without the secret; Settings mailbox daily-cap edit and soft disconnect; suppression add/remove; defaults save and restore; `/spike` still renders.
- **Verified against the production database:** the seeded claim engine passed **12/12** — weekday/window rejection, zero and reached daily caps, mailbox gap, two concurrent claims never returning the same row, and the one-active-enrollment 409 constraint.
- **Scheduler confirmed:** the Supabase `gatherer-tick` job is active, runs every minute, and its scheduled calls to the deployed endpoint return 200; an unauthenticated call returns 401.
- **Cleanup:** every seeded mailbox, sequence, template, lead, enrollment, message, and suppression entry was deleted (zero residue); the admin-minted session was revoked; settings were restored. OAuth connect remains a manual check, and the live send / stop-on-reply / DSN bounce / retry criteria remain deferred to M5 by Ben's decision.
- **Docs corrected:** the failure policy now matches the hardened code (429 retries at 60s/300s; network/timeout, 408, and 5xx reconcile by RFC 822; sender-side 4xx stops without bounce or suppression), and the sending tick, poll application, pixel, and Settings are described as implemented rather than planned. Merged at `3bfdb72`.
- **Where:** deployed `main` at `870fa32`; evidence in `Core Documentation/project_status.md`.

## 2026-11-15 — M4 sending engine and Settings implemented (live Gmail verification deferred to M5)

- **Added:** Migration `20261115190000_m4_sending_engine.sql` (applied to the linked project): `messages.mailbox_id/to_email/rendered_body/rendered_body_text/claimed_at/reconcile_attempts`, a DB default for `tracking_token`, `events.source_message_id`, claim-supporting indexes, unique event/suppression keys, and `public.claim_due_message()` — a `SECURITY DEFINER` function executable only by `service_role` that locks `messages` and `mailboxes`, enforces the sequence weekday/window (sequence timezone), the per-mailbox daily cap (settings timezone), the mailbox gap, and marks the row `sending` with a generated RFC 822 id and a randomized next-send gap.
- **Added:** The sending engine: `app/api/cron/tick` (cron-secret), `lib/engine/{send,preflight,reconcile,after-send}.ts`, and `lib/engine/{retry,time-window,render}.ts`. One message per tick; never auto-retried; ambiguous sends reconcile by RFC 822 Message-ID; retries back off 60s then 300s up to 3 attempts; stuck `sending` rows are proven before retry; revoked tokens pause the mailbox; suppression and a prior-thread reply check run immediately before every send; the next step is scheduled using that step's `days_after_previous` inside the sequence window.
- **Added:** HTML email support in `lib/gmail/mime.ts` (`multipart/alternative` with plain-text + HTML), HTML-escaped attribute interpolation in `lib/engine/render.ts`, and the open pixel at `/api/t/o/[token]` (always a 1×1 GIF; records `open` events with proxy/own-view heuristics).
- **Changed:** The poll now writes `events`, stops enrollments (`replied`/`bounced`/`stopped`), adds suppression, and cancels remaining steps, using a new `lib/poll/{match,decide,optout-text}.ts`; `spike_sends` recording continues until the M0 day-8 sign-off.
- **Added:** Settings: owner-gated `GET|PATCH /api/settings`, `PATCH|DELETE /api/mailboxes/:id`, `GET|POST /api/suppression`, `DELETE /api/suppression/:id`; rebuilt Mailboxes (status, token age, inline daily cap, Reconnect, Disconnect), Suppression (search, add, remove), and Defaults (timezone, default cap, gaps) pages. Mailbox connect is owner-gated and the OAuth callback lands on `/settings`; `/spike` still works.
- **Deferred by Ben:** the `/u/<token>` opt-out link/page and the `include_optout` line (M5), and live Gmail send/reply/bounce verification (M5).
- **Fixed after review (2026-11-15):** the mandatory reviewer found a double-send path and several hardening gaps, all fixed:
  - **Never-retry classification corrected:** a network error/timeout (no HTTP status), a 408, or a 5xx is now **ambiguous** (reconcile by RFC 822, never resend); 429 remains retryable; 401 and permission 403 pause the mailbox; a 403 rate limit retries; other 4xx failures stop the enrollment without bounce or suppression (the DSN/reply poll supplies bounces and suppression).
  - **Concurrent reconciliation hardened:** `messages(enrollment_id, step_id)` is unique and `createNextMessage` is an idempotent upsert; `messages.after_send_pending` marks sent rows whose next-step scheduling has not finished, and the tick resumes them, so a transient DB failure cannot stall a sequence or duplicate a follow-up.
  - **Metrics:** replies and bounces matched to a `completed` enrollment now record their `events` row without changing the status.
  - **“Stop” detection:** only a bare stop, an explicit “stop emailing/sending/contacting…”, or the existing unsubscribe phrases count; ordinary prose containing “stop” is a reply.
  - Scheduling never places a next step on a weekend the claim cannot send; a duplicate suppression race returns 409; the /spike OAuth anchor is lint-exempt because it needs a full document navigation.
  - **Second review pass:** after-send now re-reads the enrollment and never overwrites a terminal status (a reply that landed during an ambiguous send stays `replied`); sender-side 4xx failures stop the enrollment without bouncing or suppressing the lead (the DSN poll remains the bounce path); reconciliation lookup failures count toward the unconfirmed limit so they cannot starve recovery, and a context-missing row clears `after_send_pending`; the poll applies in-run status changes so one slice cannot regress `stopped` to `replied`; a 403 `dailyLimitExceeded` retries instead of pausing the mailbox.
  - New migration `20261115200000_m4_engine_hardening.sql` adds `messages.after_send_pending`, its index, and the unique `(enrollment_id, step_id)` index. **Applied to the linked project on 2026-11-15 with Ben's approval** (the messages table was empty, so the unique index applied cleanly).
- **Merged:** `main` with `--no-ff` at `870fa32`; the second reviewer pass's findings were fixed in `c37774b` (terminal-status protection in after-send, no suppression on sender-side 4xx, reconciliation fairness and pending-flag cleanup, in-run poll status overrides, daily-limit retry). Checks passed on the merged tree.
- **Verified locally (2026-11-15):** lint, typecheck, **525 tests in 39 files**, and build pass. A seeded claim check passed 12/12 (weekday/window, zero and reached daily caps, mailbox gap, two concurrent claims never duplicating, one-active-enrollment 409). A runtime check passed 17/17 (pixel GIF/benign/proxy/owner-cookie/unknown/HEAD, tick 401, mailboxes cap + disconnect, suppression add/remove, defaults save, `/spike` renders). Zero seeded residue; settings restored.
- **Where:** `supabase/migrations/20261115190000_m4_sending_engine.sql`, `lib/engine/**`, `lib/poll/**`, `lib/settings/**`, `lib/supabase/{messages,enrollments,settings,suppression,tracking}.ts`, `app/api/cron/tick/route.ts`, `app/api/t/o/[token]/route.ts`, `app/api/{settings,mailboxes,suppression}/**`, `app/(app)/settings/**`, `components/settings/**`, `lib/gmail/{mime,client,types}.ts`, `lib/spike/check-mailbox.ts`.

## 2026-11-15 — M3 verified on production

- **Verified:** all five M3 criteria passed on the deployed Vercel app with authenticated Playwright runs against `main`: **25/25** checks (browser tab titles on nine routes; the compact Templates header and **Email template** / **Created** rows with name/subject/created/chevron; composer formatting, link and image insert, attribute insert with fallback; saved HTML persistence; prefilled edit; delete; 375px layout) and **8/8** Companies inline-tag checks. Unauthenticated `/api/templates` returns 401 and `/sequences/templates` redirects to `/login`.
- **Cleanup:** every temporary template, company, list, and tag was deleted with zero residue, and the admin-minted sessions were revoked.
- **Why:** M3 is done only when the deployed app passes its criteria, not just local checks.
- **Where:** production `main` (review fixes at `756c2e7`); evidence in `Core Documentation/project_status.md`.

## 2026-11-15 — M3 review follow-ups: template paging, cheaper list, honest bulk counts

- **Fixed:** `listTemplates()` now pages past Supabase's 1,000-row response cap, and accepts `{ withRates: false }`. The Templates page uses that option, so loading the list no longer runs the `sequence_steps → messages → events` open-rate chain it never displays; `GET /api/templates` still returns rates.
- **Fixed:** Bulk delete results count only rows that actually existed. A repeated or stale id is neither deleted nor failed, for both leads and companies.
- **Verified locally (2026-11-15):** lint, typecheck, **380 tests in 31 files**, and build pass. An authenticated Playwright run seeded 1,005 templates and confirmed both `GET /api/templates` and the Templates page return all 1,005; bulk-delete API calls with one real and one missing id returned `{deleted:1, failed:0}`, and a missing-only request returned zero. Zero seeded residue and the session was revoked. The M3 checklist passed 25/25 and the inline company-tag check 8/8.
- **Merged:** `main` with `--no-ff` at `756c2e7`; the mandatory reviewer pass found no blocking findings (four Low notes: a duplicated JSDoc line on `listTemplates`, the shared 1,000-row Max Rows assumption, multi-page read isolation, and a log wording nit).
- **Where:** `lib/supabase/templates.ts`, `app/(app)/sequences/templates/page.tsx`, `lib/supabase/leads.ts`, `lib/supabase/companies.ts`.

## 2026-11-15 — M3 templates and Leads polish merged to main

- **Changed:** Merged `m3-templates-and-leads-polish-2026-11-15-182643` into `main` with `--no-ff` at `c24f819`. It brings M3 Templates (the pure renderer and schemas, owner-gated template CRUD/preview APIs, the **Email template** / **Created** list with name/subject/created rows and a chevron row link, the TipTap email composer with no preview and Delete on the edit page) and the Leads/Companies polish (compact single-line headers, contact avatars, inline field editing, inline company tags in the Custom tags cell, page-scoped selection with bulk delete and list membership, user-selectable folder colors with two additive migrations, and per-route browser tab titles).
- **Fixed before merge:** the mandatory reviewer flagged docs claiming the template row shows the subject while the code rendered the body opening. Ben chose the subject; commit `db6f081` renders `template.subject` and corrects the affected docs.
- **Verified:** the `feature-dev:code-reviewer` pass found no blocking findings; lint, typecheck, **380 tests in 31 files**, and build pass on the merged tree. M3 is **not** verified on production yet.
- **Where:** `main` at `c24f819`; `lib/templates/**`, `lib/supabase/templates.ts`, `app/api/templates/**`, `app/(app)/sequences/templates/**`, `components/templates/**`, the Leads/Companies workspaces and `/api/{leads,companies}/bulk`, `supabase/migrations/20261115165000_folder_color.sql` and `20261115172000_folder_color_brown.sql`.

## 2026-11-15 — Public demo site requirement and isolation plan recorded

- **Added:** The final MVP building step is a separate public demo for friends and recruiters: a shareable link with fictional fixtures, its own deployment, no production Supabase project or secrets, no Gmail sending/mailbox/cron/pixel/opt-out, and no server-side storage of visitor input. It must not be able to reach or affect the production app or database.
- **Added:** [`docs/reference/demo-site.md`](docs/reference/demo-site.md) — hard constraints, the recommended `DEMO_MODE` separate-project architecture and data seam, options considered (an ephemeral demo database is rejected under the no-storage rule), a work breakdown, and an isolation checklist. Spec §1.6 now carries the acceptance checklist; the README roadmap and project status list the demo as the final step after MVP acceptance.
- **Why:** Ben wants to show the finished app to friends and potential recruiters without exposing real data, mailboxes, or the production database.
- **Where:** `Core Documentation/gatherer-project-spec.md` §1.6, `Core Documentation/docs/reference/demo-site.md`, `Core Documentation/reference_docs.md`, `Core Documentation/project_status.md`, `Core Documentation/architecture.md`, `Core Documentation/CLAUDE.md`, `README.md`.

## 2026-11-15 — Primary buttons use the Gatherer turquoise

- **Changed:** The Button `default` variant now uses the brand turquoise (`bg-brand text-white hover:bg-brand-hover`) instead of the black primary. `brand` remains an explicit alias, so create/add call sites are unchanged. Save, non-destructive confirm actions, dialog submits, and any future unlabeled primary button are now turquoise; destructive buttons stay red, and outline/secondary/ghost/link are unchanged.
- **Why:** Requested: every black button should use the Gatherer accent, now and going forward.
- **Verified locally (2026-11-15):** the template editor’s `default`-variant Save computes to `rgb(34, 157, 200)` with white text in the authenticated browser; Cancel/Delete remain white outline (Delete red). Typecheck, lint, **377 tests in 31 files**, and build pass.
- **Where:** `components/ui/button.tsx`, `Core Documentation/CLAUDE.md` (design style).

## 2026-11-15 — Templates header is just the title; subject restored again

- **Changed:** The Templates page header now reads only **Templates**; the `/ N templates` breadcrumb and its `countLabel` were removed.
- **Changed:** The second line under each template name is the subject again. The working file had reverted to the body preview a second time (an outside concurrent write — the file is untracked); the row now renders `template.subject` unconditionally and no longer imports `templateBodyText`.
- **Why:** Requested: the count is noise in the header, and the subject — not the body — should identify each template under its name.
- **Verified locally (2026-11-15):** an authenticated browser screenshot shows the plain **Templates** title, the Email template / Created column titles, and name/subject rows; typecheck, lint, **377 tests in 31 files**, and build pass.
- **Where:** `components/templates/templates-workspace.tsx`.

## 2026-11-15 — People search placeholder fits

- **Changed:** The People placeholder ("Search by name, email, company, or title") now renders at 12px instead of 14px, using a new `SearchInput` `inputClassName` hook so the change stays scoped to this search. An empty search also releases the right padding reserved for the clear/spinner controls, and the People search width is `sm:w-72` (previously `sm:w-64 lg:w-72`).
- **Why:** Requested: the placeholder was cut off at "company". Only 192px of the 288px input was available for text while empty.
- **Verified locally (2026-11-15):** measured in the authenticated browser at 1440px and 800px — the 230px placeholder fits in 242px of content; typing restores the 64px right padding and shows the clear button. Typecheck, lint, **377 tests in 31 files**, and build pass.
- **Where:** `components/common/search-input.tsx`, `components/leads/leads-workspace.tsx`.

## 2026-11-15 — Company tags are edited directly in the cell

- **Changed:** The Custom tags cell is now the tag editor. Clicking it opens a popover with a “Search or create a tag” field: typing filters existing tags, choosing one attaches it, and a name that does not exist offers **Create “<name>”** (case-insensitive reuse still applies). Applied tags appear as removable chips inside the popover, and each attach/remove saves immediately through `POST|DELETE /api/companies/:id/tags`.
- **Removed:** The Tags action in the selection toolbar and the `CompanyTagsDialog` (file deleted). Edit, Delete, Add to list, and Remove from list remain in the toolbar.
- **Why:** Requested: add tags straight from the cell rather than through a menu and dialog.
- **Verified locally (2026-11-15):** typecheck, lint, **377 tests in 31 files**, and build pass. An authenticated Playwright run against the local dev server created a temporary company, confirmed the toolbar has no Tags action, opened the cell, created a tag, confirmed it in the database, reloaded to confirm persistence, removed it, and confirmed the cell returned to “—” with zero residue; the temporary session was revoked.
- **Where:** `components/companies/company-tags-cell.tsx`, `components/companies/company-columns.tsx`, `components/companies/companies-workspace.tsx`.

## 2026-11-15 — Templates list has Email template and Created column titles

- **Added:** Two column titles above the templates rows: **Email template** over the name/subject block and **Created** over the date. They use the table-header style (`text-xs font-medium tracking-wide text-gray-500`), share the row's `px-2`/`gap-8` rhythm, and the created column has a fixed 7rem width so the date sits under its title.
- **Changed:** The row's second line is the subject again; the file had reverted to the body preview. The templates loading skeleton now reserves the same column-title and date width.
- **Why:** Requested: label the two data columns so the list reads like a table without adding column rules.
- **Verified locally (2026-11-15):** lint, typecheck, **377 tests in 31 files**, and build pass. Not browser-verified (the dev server requires owner login) and not deployed.
- **Where:** `components/templates/templates-workspace.tsx`, `app/(app)/sequences/templates/loading.tsx`.

## 2026-11-15 — Browser tab title follows the current page

- **Changed:** Every route exports its own `metadata.title`, so the browser tab names the page instead of always reading “Gatherer”: People, Companies, Sequences, Inbox, Engagement, Templates, New template, Edit template, Finder, Settings, Defaults, Suppression, Log in, and Spike. The root layout keeps “Gatherer” as the default (for example the root redirect).
- **Why:** Requested: the tab should make it obvious which page is open.
- **Verified locally (2026-11-15):** typecheck, lint, and build pass; an authenticated Playwright run read each expected title on nine routes and confirmed “Edit template” after navigating from the list.
- **Where:** `app/**/page.tsx`, `app/layout.tsx` (default title).

## 2026-11-15 — Page headers sit on one line above a gray rule

- **Changed:** People, Companies, and Templates share one header band: the title plus context (list name or template count), search, and the add button are on one line, followed by a gray bottom rule (`border-b border-gray-200`) and a little space before the table or list.
- **Changed:** The title and context share one typographic treatment: the folder name (or the page name when the list is unfiled), a gray forward slash, and the list name are all `text-lg font-medium` in black, so they read as one heading (for example `Lehigh / Delta Upsilon`, falling back to `People / Delta Upsilon` when unfiled; Templates shows `Templates / 2 templates`); with no list selected only the page name shows. The Companies "no list" header gets the same rule, and the loading skeletons mirror it.
- **Why:** Requested: add actions belong on the page header line, and the header should be visibly separated from the content below it.
- **Verified locally (2026-11-15):** lint, typecheck, **377 tests in 31 files**, and build pass. Not browser-verified (the dev server requires owner login) and not deployed.
- **Where:** `components/leads/leads-workspace.tsx`, `components/companies/companies-workspace.tsx`, `components/templates/templates-workspace.tsx`, `app/(app)/leads/loading.tsx`, `app/(app)/leads/companies/{loading,page}.tsx`, `app/(app)/sequences/templates/loading.tsx`.

## 2026-11-15 — Templates list shows the subject and separates rows with gray lines

- **Changed:** The second line under each template name is now the template subject (for example, name "cold outreach to founders" with the subject "Lehigh student looking to learn more"), not the visible opening of the body. The list no longer imports `templateBodyText`; `lib/templates/body.ts` still serves the body schema's content check.
- **Changed:** Rows are separated by a gray horizontal rule (`divide-y divide-gray-200`). There are no vertical/column rules, keeping the list's columns line-free.
- **Why:** Requested: the subject identifies a template more usefully than the body opening, and the rows needed visible separation.
- **Verified locally (2026-11-15):** lint, typecheck, **377 tests in 31 files**, and build pass. Not browser-verified (the dev server requires owner login) and not deployed.
- **Where:** `components/templates/templates-workspace.tsx`.

## 2026-11-15 — Row selection and bulk actions replace the per-row 3-dot menus

- **Changed:** People and Companies now open with a checkbox column at the far left, aligned with the other columns' text inset, instead of a 3-dot menu on the right. Selecting rows drops a bar in above the table that reads "N selected", lists the actions inline, and offers a clear (×) button. The bar keeps the single-record actions (Edit for People; Edit and Tags for Companies, enabled with exactly one selected row) and adds bulk Delete and Add to list / Remove from list for any selection. The header checkbox selects or clears the whole page and shows an indeterminate state for a partial selection.
- **Added:** `POST /api/leads/bulk` and `POST /api/companies/bulk`, owner-gated like every other audience handler, with `delete`, `add_lists`, and `remove_lists` over up to 100 unique ids in one request. Memberships are one `upsert` (add) or one `delete` (remove); bulk lead delete reports `deleted` / `blocked` / `failed`, because a lead in an enrollment is still refused. The add/remove picker groups lists by folder, excludes the current list when adding, and offers only lists a selected row belongs to when removing.
- **Changed:** Selection is page-scoped and resets when the list, search, or page changes (the server page keys the workspace by those values). The old `lead-row-actions.tsx` and `company-row-actions.tsx` are deleted; nothing renders a per-row menu any more.
- **Why:** Requested: select one or many rows from the left and act on them from a single bar, including editing several records at once.
- **Verified locally (2026-11-15):** lint, typecheck, **377 tests in 31 files** (new `listGroups` and bulk-schema cases), and build pass. Not browser-verified — the local dev server requires owner login — and not deployed.
- **Where:** `components/common/{data-table,selection-toolbar}.tsx`, `components/ui/checkbox.tsx`, `components/lists/list-membership-dialog.tsx`, `components/{leads,companies}/**`, `app/(app)/leads{,/companies}/page.tsx`, `app/api/{leads,companies}/bulk/route.ts`, `lib/supabase/{leads,companies}.ts`, `lib/lists/{schema,tree}.ts`.

## 2026-11-15 — List member counts moved into the sidebar

- **Changed:** Each list in the People/Companies mini sidebar now shows its total member count as a plain number to the right of the name. The count comes from one per-type membership scan attached in `getListTree`, and refreshes with the tree after adds, deletes, or list-membership changes.
- **Removed:** The `N people` / `N companies` count beside the list name in the page header; the header now shows just the list name.
- **Note:** The sidebar number is the unfiltered total for the list, so a table search does not change it.
- **Why:** Requested: the quantity belongs next to the list it describes, not above the table.
- **Verified locally (2026-11-15):** typecheck, lint, **370 tests in 31 files**, and build pass.
- **Where:** `lib/lists/types.ts` (`AudienceList.member_count`), `lib/supabase/lists.ts` (`listMemberCounts`, `getListTree`), `components/lists/list-panel.tsx`, `components/{leads,companies}/*-workspace.tsx`.

## 2026-11-15 — Create/add actions use the brand accent

- **Changed:** Added a `brand` Button variant (`bg-brand text-white hover:bg-brand-hover`) and applied it to create/add actions: Add lead, Add company, Add template, the create-mode submit buttons in the lead, company, folder, and list dialogs, Create tag, and the New folder/New list icon buttons. Edit-mode Save buttons remain the default black primary.
- **Why:** Requested: any button that adds something (`new`, `add`, `create`) should use the Gatherer accent blue `#229DC8`.
- **Verified locally (2026-11-15):** typecheck, lint, and build pass; the compiled CSS includes `.bg-brand`. A concurrent M3 body-test assertion was failing at the time and was fixed later the same day.
- **Where:** `components/ui/button.tsx`, `components/{leads,companies}/{*-workspace,*dialog,company-tags-dialog}.tsx`, `components/lists/{folder-dialog,list-dialog,list-panel}.tsx`, `components/templates/templates-workspace.tsx`.

## 2026-11-15 — Leads table refinements: folder icons, brown, avatars, compact header

- **Changed:** A collapsed folder's icon is now filled with its color; expanding returns it to the outline style. The small colored dot beside the folder name is gone.
- **Added:** A brown folder color (`#8a5a2b`) in the Color submenu. Migration `20261115172000_folder_color_brown.sql` replaces `folders_color_check` to include `'brown'` (no RLS/grant changes), applied to the linked project on 2026-11-15. Automatic assignment still hashes over the original ten hues, so existing automatic colors do not shift; brown is opt-in.
- **Added:** Circular contact avatars next to lead and company names. Person initials use the first and last name words ("Adam Wax" → "AW"); companies use the first letter ("Nardello & Co." → "N"). The pastel tone is an FNV-1a hash of the record id (`lib/contacts/avatar.ts`), so it is stable per record. `EditableCell` gained an optional `leading` slot and the whole cell stays click-to-edit.
- **Changed:** The People and Companies headers are compact: the title is `text-lg`, search sits in the same row as the title and Add button (label visually hidden), and the record count moved to the right of the list name ("Networking · 23 people"). The separate count sentence and search row are gone; both loading skeletons mirror the layout.
- **Why:** Requested folder-state clarity and a brown option, contact recognition in the tables, and more vertical room for the table.
- **Verified locally (2026-11-15):** lint, typecheck, **361 tests in 29 files** (14 avatar tests and new brown palette cases), and build pass. No authenticated browser check and no deploy; the code is uncommitted.
- **Where:** `components/lists/list-panel.tsx`, `lib/lists/folder-color{,.test}.ts`, `supabase/migrations/20261115172000_folder_color_brown.sql`, `lib/contacts/avatar{,.test}.ts`, `components/common/{contact-avatar,editable-cell,search-input}.tsx`, `components/{leads,companies}/{lead-columns,company-columns,*-workspace}.tsx`, `app/(app)/leads/**/loading.tsx`.

## 2026-11-15 — M3 Templates implemented (not yet merged or deployed)

- **Added:** Template CRUD at `/sequences/templates`. The list uses the compact header style (title and **Add template** top right) and a relaxed row layout under **Email template** / **Created** titles: a large template name with its subject on one truncated line beneath it, the created date, and a chevron that links the whole row into editing. There is no 3-dot menu and no open-rate column; Delete lives on the edit page. Editing uses dedicated routes (`/sequences/templates/new` and `/sequences/templates/[id]`).
- **Added:** The editor is a single email composer rather than separate fields. The template name sits above a mail-style card with a subject row, a formatting toolbar (bold, italic, underline, bulleted/numbered lists, link, image, undo/redo), a rich HTML body, and an **Insert attribute** popover at the bottom that lists each of the six attributes with an optional fallback field beside it. Images and links are inserted by URL (email cannot reference local files). There is deliberately **no preview**: the sequence wizard previews rendered emails and flags unresolved attributes in M5.
- **Added:** `lib/templates/render.ts`, the pure renderer shared by `/api/templates/preview` and the future sequence preview. It scans with `indexOf` (no regex), resolves the six spec §1.5 attributes, derives first/last name from `full_name`, and treats everything after the first pipe as the fallback (`{{a|b|c}}` → `b|c`). An empty value without a fallback and an unknown attribute render as empty text and are reported in `unresolved`; a raw token is never emitted, including when a fallback contains braces.
- **Added:** Shared schemas in `lib/templates/schema.ts` (name 200 single-line, subject 200 single-line, HTML body 20,000 that must contain text or an image), HTML-body helpers in `body.ts`, the created-date formatter in `format.ts`, the built-in sample lead in `sample.ts`, and the pure open-rate aggregator in `open-rate.ts`. TipTap (`@tiptap/react`, `@tiptap/pm`, `@tiptap/starter-kit`, `@tiptap/extension-image`) provides the composer.
- **Added:** `GET|POST /api/templates`, `PATCH|DELETE /api/templates/:id`, and stateless `POST /api/templates/preview` per spec §2.4, all owner-gated with no-store responses. New error codes `template_not_found` (404) and `template_in_use` (409) are added to `lib/supabase/pg-errors.ts` and `lib/api/error-copy.ts`.
- **Added:** Open rate, computed as distinct `messages` with `status = 'sent'` joined through `sequence_steps.template_id` against messages with any `type = 'open'` event. `probable_proxy` opens count, override steps still attribute to their template, and `rate` is `null` when nothing was sent. Hydration is four batched queries (100 ids per `.in()`), never per template, paged past the project's 1,000-row response cap. Nothing sends until M4, and the list does not display it yet.
- **Changed:** The `/sequences/templates` placeholder claiming milestone M6 is gone; every route boundary has its `loading.tsx`/`error.tsx`.
- **Fixed after review:** open-rate hydration pages every `.in()` batch, because Supabase silently caps responses at the project Max Rows (1,000) and a sequence with more sent messages would otherwise report a wrong rate. A fallback containing braces is treated as absent so a raw token can never be reassembled into rendered output, and `sample_lead: null` now means the default sample.
- **Why:** Spec §1.6 M3 — reusable openers and follow-ups with attribute personalization — with Ben's UI revision: a minimal Name/Created list and one email composer; attribute preview belongs to the sequence wizard.
- **Verified locally (2026-11-15):** lint, typecheck, **370 tests in 31 files** (new `templates/{render,schema,open-rate,body,format}` suites), and build pass; the route manifest lists `/api/templates`, `/api/templates/[id]`, and `/api/templates/preview`. Unauthenticated APIs return 401 and `/sequences/templates` redirects to `/login`. An authenticated Playwright run against the local dev server (temporary admin-minted session, revoked afterwards, template deleted) passed 16/16 checks: compact header, the name/body-opening/created/chevron row, bold/attribute/image insertion, HTML persistence, row-link edit, delete from the editor, and no horizontal overflow at 375px. **Not merged or verified on production; no new migration.**
- **Where:** `lib/templates/**`, `lib/supabase/templates.ts`, `app/api/templates/**`, `app/(app)/sequences/templates/**`, `components/templates/**`, `lib/supabase/pg-errors.ts`, `lib/api/error-copy.ts`, `package.json`.

## 2026-11-15 — Leads table and sidebar interaction polish

- **Changed:** The People/Companies segmented control animates a white pill between the tabs. The pill is measured from the active tab, transitions `transform`/`width` over 200ms, and is disabled under `prefers-reduced-motion`. A click moves it optimistically and the pathname resyncs it; both tab links use `prefetch`.
- **Changed:** Lead `full_name`, `email`, `company`, and `job_title` cells and company `name`, `location`, and `size` cells are click-to-edit. Enter or blur saves that one field through the existing `PATCH /api/leads/:id` or `PATCH /api/companies/:id` using the shared Zod schema; Escape cancels; a failure reverts the optimistic value and shows the API message. Saves call `router.refresh()`. URLs, sending status, tags, and the 3-dot dialogs are unchanged.
- **Added:** Rainbow folder colors. A folder without a stored color is hashed (FNV-1a) into a 10-hue static-class palette; the folder icon and dot use the color and nested list icons use a softer tint. The folder 3-dot menu now has a **Color** submenu with Automatic plus the 10 colors, and the choice is stored on the folder.
- **Added:** Migration `20261115165000_folder_color.sql` — additive nullable `folders.color text` plus a `folders_color_check` constraint over the 10 palette names. No table/RLS/grant changes; applied to the linked project on 2026-11-15. `PATCH /api/folders/:id` now accepts `{ color }` (or `{ color: null }` to return to Automatic), and `folderUpdateSchema` requires at least a name or a color.
- **Changed:** Table rows, headers, and footers use explicit `border-gray-200` horizontal rules, and every column after the first now has a gray vertical separator (`border-l`, first column excluded).
- **Changed:** Expanding or collapsing a folder slides its list group with a 150ms `grid-template-rows` transition; collapsed lists are `inert` and `aria-hidden`.
- **Changed:** Faster People/Companies switching. The server `redirect()` that canonicalized a missing or stale `?list_id` is gone; each page renders the resolved list on the first request and a client `CanonicalListUrl` rewrites the address bar with `history.replaceState` (no second request; `q`, `page`, and `page_size` are preserved). `next.config.ts` sets `experimental.staleTimes` to 30s for dynamic and static client-router entries, and the Companies loading boundary mirrors the People one.
- **Why:** Requested: animate the audience toggle, remove the extra 3-dot step for common edits, distinguish folders by color, soften the row rules, and reduce the perceived latency between the two tables.
- **Verified locally (2026-11-15):** `npm run lint`, `npm run typecheck`, **301 tests in 25 files**, and `npm run build` pass. No authenticated browser check and no deploy; the code changes are uncommitted (the `folders.color` migration is applied).
- **Where:** `components/app-shell/sub-nav.tsx`, `components/common/{editable-cell,canonical-list-url}.tsx`, `components/{leads,companies}/*`, `components/lists/{list-panel,folder-dialog}.tsx`, `components/ui/table.tsx`, `lib/lists/{types,schema,folder-color}*.ts`, `lib/supabase/folders.ts`, `app/(app)/leads/**`, `next.config.ts`, `supabase/migrations/20261115165000_folder_color.sql`.

## 2026-11-15 — M1 verified on production

- **Verified:** all three M1 criteria passed on the deployed Vercel app: owner email/password login succeeded; a temporary non-owner account was rejected with the generic error (then deleted); Supabase `disable_signup` is true and a public signup attempt returned 422; unauthenticated pages redirect and APIs return 401; the left nav expands 64px → 176px on hover, Settings is pinned at the bottom, the People/Companies sub-page column renders, and the mobile drawer opens; body font is Inter, `--brand` is `#229DC8`, and the 32px logo lockup renders.
- **Why:** M1 is done only when the deployed app passes its criteria, not just local checks.
- **Where:** production `main`; `proxy.ts`, `lib/auth/**`, `app/(auth)/login/**`, `app/(app)/layout.tsx`, `components/app-shell/**`, `app/layout.tsx`, `app/globals.css`; evidence in `Core Documentation/project_status.md`.

## 2026-11-15 — M2 verified on production

- **Verified:** all five M2 criteria passed on the deployed Vercel app with an authenticated Playwright run: folder/list create, rename, delete, and Unfiled display for both types; lead/company add and edit with blank optional fields; duplicate-email message; multi-list membership; all specified table columns; live search and no-match state; tag create/apply and case-insensitive reuse; company search; mobile Lists disclosure; and the list-delete warning. A temporary 5,000-lead seed rendered page 1 (50 rows) in 1.28s and page 100 in 1.03s, with search and no-match states working.
- **Fixed during verification:** blank Company/Job title (and company Location/Size) were rejected because the forms send `null`; the shared schemas now accept omitted/null/empty values, and the Companies header now reads "Company name" per spec. Both merged at `c5447e4` with regression tests.
- **Cleanup:** every seeded row/list/folder and all checklist test data were deleted with zero residue; the temporary admin-minted session was revoked.
- **Why:** M2 is done only when the deployed app passes its criteria, not just local checks.
- **Where:** production `main` with M2 at `c5447e4`; `lib/{leads,companies}/schema.ts`, `components/companies/company-columns.tsx`, `Core Documentation/project_status.md`.

## 2026-11-15 — M2 merged to main

- **Changed:** M2 (Leads and Companies) merged to `main` with `--no-ff` at `8366177`. The branch added list-scoped People and Companies pages, folder/list/member/lead/company/tag APIs, audience repositories, shadcn/ui + TanStack Table v8, the M2 audience indexes, the Inter theme, the segmented Leads sub-nav, and the searchable folder picker.
- **Verified:** the mandatory `feature-dev:code-reviewer` pass found no blocking findings; lint, typecheck, 285 tests in 24 files, and build pass. Local DB smoke tests and a cleaned-up 5,000-row timing are recorded in `project_status.md`.
- **Why:** M2 is the first real feature milestone and the data foundation for sequences and outreach.
- **Where:** `main` at `8366177`; `app/(app)/leads/**`, `app/api/{folders,lists,leads,companies,tags}/**`, `lib/{lists,leads,companies,api}/**`, `components/{common,lists,leads,companies,ui}/**`, `supabase/migrations/20261115140000_m2_indexes.sql`.
- **Fixed after merge:** blank optional lead/company fields were rejected by the shared Zod schemas because the form sends `null`; the schemas now accept omitted, `null`, and empty values (omitted PATCH fields stay untouched). The Companies header now reads "Company name" per spec. Both merged at `c5447e4` with regression tests.
- **Verified locally (2026-11-15):** an authenticated Playwright run against the local dev server passed all 22 M2 interactions (folder/list CRUD, multi-list lead save, duplicate email, edit, search, tags, company columns, mobile, list-delete warning). All test data was deleted afterward.
- **Later verified** on the deployed app on 2026-11-15 (see the entry above).

## 2026-11-15 — Create a folder from the new-list dialog

- **Changed:** The Folder field in the New list and Rename list dialogs is now a searchable combobox instead of a plain select. Typing filters folders case-insensitively; when no folder has that exact name, a "Create folder "<name>"" row appears and `POST /api/folders` creates it, selects it, and leaves the dialog open. Typing the name of an existing folder (ignoring case and surrounding space) selects it instead of creating a duplicate. The sidebar picks the new folder up because the panel refreshes the tree.
- **Added:** `components/ui/popover.tsx` (Radix popover, hand-copied in the existing shadcn style) and the pure helpers in `lib/lists/folder-picker.ts` (`mergePickerFolders`, `buildFolderPickerOptions`, `findFolderByExactName`) with tests in `lib/lists/folder-picker.test.ts`. `compareByName` is exported from `lib/lists/tree.ts` so the picker and the sidebar share one ordering.
- **Why:** Requested: when the right folder did not exist, there was no way to attach the list to it without cancelling the dialog and creating the folder first.
- **Verified locally (2026-11-15):** lint, typecheck, **285 tests in 24 files**, and build pass. No authenticated browser check and no deploy.
- **Where:** `components/lists/{list-dialog,list-panel}.tsx`, `components/ui/popover.tsx`, `lib/lists/{folder-picker,folder-picker.test,tree}.ts`.

## 2026-11-15 — Leads mini-nav merges People/Companies with the list tree

- **Changed:** The Leads sub-nav is now one column: People and Companies sit side by side as a segmented control, and the folder/list tree (with the new-folder and new-list buttons) renders directly beneath them. The page supplies that panel to the app shell through a new `SidebarSlot` portal (`components/app-shell/sidebar-slot.tsx`), so the fetch stays in the page. On mobile, People/Companies stay side by side and the panel sits behind a "Lists" disclosure.
- **Changed:** The old in-content `ExplorerLayout` sidebar is gone; the People and Companies tables now use the full content width, with a tighter header, full-width search placement, and roomier table cells/headers.
- **Fixed:** Dialog and alert-dialog overlays no longer dim the page black; the page stays white behind a dialog. Dialog, alert-dialog, dropdown-menu, and select surfaces are explicitly white (`bg-white`) instead of relying on theme tokens, so a stale/missing token can no longer render a transparent popup.
- **Why:** Requested UI cleanup: fewer stacked sidebars, horizontal audience tabs, no gray screen wash, opaque popups.
- **Where:** `components/app-shell/{sub-nav,nav-config,sidebar-slot}.tsx`, `components/app-shell/app-shell.tsx`, `components/{leads,companies}/*`, `components/lists/list-panel.tsx`, `components/ui/{dialog,alert-dialog,dropdown-menu,select,button,table}.tsx`, `components/common/data-table.tsx`, `app/(app)/layout.tsx`, `app/(app)/leads/companies/page.tsx`; removed `components/lists/explorer-layout.tsx`.

## 2026-11-15 — Application font changed to Inter

- **Changed:** The app typeface is Inter instead of Outfit. `app/layout.tsx` loads Inter at weights 300/400/500/600/700 through `next/font/google` with the `--font-inter` variable, and `app/globals.css` points `--font-sans` and the `body` stack at it. Weight roles are unchanged: light → 300, normal → 400, medium → 500, bold → 700; 600 is loaded because `font-semibold` is used in existing components.
- **Why:** Requested design change; Inter replaces Outfit as the only typeface.
- **Where:** `app/layout.tsx`, `app/globals.css`; design references updated in `Core Documentation/CLAUDE.md`, `gatherer-project-spec.md` (§1.4, M1 criteria, §2.1), `project_status.md`, and `docs/reference/auth.md`. The spike console's `font-mono` code/ID styling is unchanged.

## 2026-11-15 — M2 Leads and Companies implemented (local, uncommitted)

- **Added:** List-scoped People (`/leads`) and Companies (`/leads/companies`) screens behind `requireOwner()`, with folder/list trees, folder and list dialogs, inline lead/company forms, company tags, debounced server-side search, and paginated TanStack Table v8 tables. Add lead requires at least one list; Add company adds to the selected list; deleting a list warns that records only in that list become unreachable.
- **Added:** Owner-gated route handlers under `app/api/{folders,lists,leads,companies,tags}/**`: folder/list CRUD, list-member add/remove, lead CRUD, company CRUD, tag get-or-create, and company tag add/remove. Every method calls `apiOwnerGate()` and returns `json`/`apiError` with `no-store`; Postgres failures map through `DataError`/`statusForDataError`, with `invalid_list`/`invalid_folder` treated as 400.
- **Added:** Audience repositories `lib/supabase/{folders,lists,leads,companies,tags,pg-errors}.ts` and pure modules `lib/{lists,leads,companies}/**`, `lib/api/{owner,responses}.ts`, `lib/pagination.ts`, `lib/validation/url.ts`, and `lib/utils.ts`. Lead rows are hydrated with all `list_ids` and a sending status derived from the latest enrollment; company rows are hydrated with tags and all `list_ids`.
- **Added:** shadcn/ui primitives (hand-copied; the CLI failed with `EALLOWSCRIPTS`), `components.json`, `@tanstack/react-table` ^8.21.3, `radix-ui`, `lucide-react`, `class-variance-authority`, `clsx`, `tailwind-merge`, and `tw-animate-css`. `app/globals.css` gains shadcn CSS variables while keeping `#229DC8` as the brand/ring color.
- **Added:** Migration `20261115140000_m2_indexes.sql` — additive indexes only: `lead_list_members(list_id, lead_id)`, `company_list_members(list_id, company_id)`, `lists(folder_id)`, `company_tags(tag_id)`, unique `tags(lower(name))`, and `leads`/`companies` `(created_at desc, id desc)`. No table, RLS, or grant changes. Applied to the linked project on 2026-11-15.
- **Why:** M2 turns the M1 shell into working audience screens and establishes the list-scoped navigation, shared Zod/API/repository patterns, and shadcn/TanStack UI that later milestones reuse. It remains local-only until committed, reviewed, and deployed.
- **Decision:** Strict lists-only UX — no All/Unlisted view; every page selects a list (or the first list in the tree). Lead create requires 1–50 unique `list_ids`; company create requires a `list_id`. Leads and companies remain separate audiences (`lists.type`), and search/pagination are server-side.
- **Decision:** Multi-step writes use sequential Supabase queries with best-effort compensating deletes rather than a database RPC or transaction. Lead membership reconciliation adds before removing so a failure never leaves a lead with no lists; tag names are normalized and compared case-insensitively in JS, with the `lower(name)` unique index resolving concurrent creates.
- **Verified locally (2026-11-15):** lint, typecheck, **275 tests in 23 files**, and build pass. Unauthenticated APIs return 401 and `/leads` redirects to `/login`; a direct PostgREST smoke test of the lead/company joins and comma/`%` search passed and was cleaned up; a 5,000-row temporary seed measured page 1 at 193ms, the last page at 85ms, and search at 95ms, then all rows/lists/folders were deleted with zero residue. **Not verified:** no authenticated browser check and no Vercel deploy of M2. M2 is in progress, not done.
- **Where:** `app/(app)/leads/**`, `app/api/{folders,lists,leads,companies,tags}/**`, `components/{common,lists,leads,companies,ui}/**`, `lib/{api,lists,leads,companies}/**`, `lib/supabase/**`, `lib/pagination.ts`, `lib/validation/url.ts`, `lib/utils.ts`, `components.json`, `app/globals.css`, `package.json`, `supabase/migrations/20261115140000_m2_indexes.sql`.

## 2026-11-15 — /git-main requires the code reviewer; guard skips background entries

- **Added:** `/git-main` always delegates the branch diff to `feature-dev:code-reviewer`; an unavailable, erroring, or unusable reviewer report fails the review, and the pass/fail report must include the reviewer result. `Agent` was added to the command's allowed tools.
- **Fixed:** The git guard skips background transcript entries by their structural `origin.kind` (`task-notification` and `peer`) as well as by text prefix (`<task-notification>`, subagent hand-backs, peer messages). A task notification arriving between `/git-main` and the merge previously revoked approval and failed closed.
- **Fixed:** Human-origin prompts are never skipped, so a typed message that begins with a skipped prefix still revokes approval instead of falling back to an older `/git-main` approval.
- **Why:** A post-merge review of the guard found both gaps; the reviewer pass is now mandatory, so `/git-main` gets an independent read of every branch.
- **Where:** `.claude/commands/git-main.md`, `.claude/hooks/git-guard.mjs`, `Core Documentation/CLAUDE.md`.

## 2026-11-15 — Hard git guard: commits and pushes are user-only

- **Added:** One `PreToolUse` hook on `Bash`/`PowerShell`, `.claude/hooks/git-guard.mjs`, wired in `.claude/settings.local.json`. It blocks `git commit`, `push`, `merge`, `rebase`, `pull`, `reset --hard`, `checkout`/`switch`, `restore`, `clean`, `update-ref`, `reflog expire`, `remote` changes, branch or tag creation/deletion, and `gh pr`/`gh release` mutations unless the latest user prompt in the session transcript is `/git-branch` or `/git-main`. No tokens, files, or timers: the typed command is the approval, and it stops applying as soon as Ben types something else.
- **Why:** Work was being committed and pushed — including directly to `main` — without Ben running the command himself. Instructions alone had not held; the guard makes it mechanical rather than advisory.
- **Where:** `.claude/settings.local.json` (git-ignored, personal), `.claude/hooks/git-guard.mjs`, `CLAUDE.md`, `Core Documentation/CLAUDE.md`.

## 2026-11-15 — Favicon from the logo mark

- **Added:** `app/icon.png` (512×512) and `app/apple-icon.png` (180×180) — the caveman mark cropped from the left of `public/Gatherer Caveman Logo (1).png`, with the white background removed and the mark recolored to the exact brand blue `#1C8EBD` sampled from the source.
- **Why:** The browser tab had no identity; the wordmark is omitted so the mark stays legible at 16–32px. Next.js file conventions emit `<link rel="icon">` and `<link rel="apple-touch-icon">` automatically, so no metadata change was needed.
- **Where:** `app/icon.png`, `app/apple-icon.png`.

## 2026-11-15 — M1 merged to main

- **Changed:** M1 (single-owner Supabase Auth, login, authenticated app shell/nav, Outfit theme, auth deep dive, and the grants-hardening migration) merged to `main` with `--no-ff` at `59f7e88`. The browser-review refinements merged at `e589349`; the repository README moved back to the root in the working tree.
- **Why:** M1 replaces the temporary spike gate with the real owner login and establishes the shell, navigation, and visual identity later milestones build on. It is merged but not production-verified.
- **Where:** `main`, `app/(auth)/**`, `app/(app)/**`, `components/app-shell/**`, `proxy.ts`, `lib/auth/**`, `lib/supabase/server.ts`, `Core Documentation/docs/reference/auth.md`, `README.md`.

## 2026-11-15 — M1 nav refinements from browser review

- **Changed:** The left nav no longer has a collapse toggle; it expands on hover and collapses when the pointer leaves, including after a mouse click. Keyboard focus still expands it (window-level input-modality tracking), so tabbing in works without pinning it open after a click.
- **Changed:** Width and motion: expanded rail/drawer narrowed from `w-60` to `w-44` (11rem), enough for the longest label plus a small margin; the expand/collapse transition is 300ms `ease-in-out` with labels animating `max-width`/`opacity` instead of mounting abruptly.
- **Changed:** The logo is one `h-8` image in an overflow-hidden wrapper that animates from `w-6` (caveman mark) to `w-24` (full 3:1 lockup), so the icon no longer shrinks when expanded; the wordmark slides in at constant icon size.
- **Changed:** Nav labels use `text-base leading-5` to match the 20px icons; the owner email is no longer displayed in the rail or mobile header; Sign out moved out of the rail into a new Account section on the Settings page.
- **Why:** Browser review of M1 found the toggle unnecessary, the expansion too abrupt and too wide, the logo shrinking, the text/icons mismatched, and the email/sign-out misplaced.
- **Where:** `components/app-shell/left-nav.tsx`, `logo.tsx`, `app-shell.tsx`, `app/(app)/layout.tsx`, `app/(app)/settings/page.tsx`.

## 2026-11-15 — M1 auth, app shell, nav, and Outfit theme (in progress)

- **Added:** Single-owner Supabase Auth on `@supabase/ssr` 0.12.7. `lib/supabase/server.ts` creates the per-request client; `lib/supabase/cookie-options.ts` sets httpOnly, SameSite=Lax auth cookies. `lib/auth/` holds the pure owner allowlist (`owner.ts`), safe `next` validation (`redirect.ts`), the shared Zod login schema (`schema.ts`), the `signIn`/`signOut` server actions (`actions.ts`), and the server-only `getOwner()`/`requireOwner()` helpers (`current-user.ts`). A non-owner account is signed out and rejected after a valid password check. No browser Supabase client is used in M1.
- **Added:** Root `proxy.ts` (Next 16 Proxy, Node runtime) protects application pages and APIs. Pages redirect to `/login?next=<path>`; APIs return a JSON 401 with `no-store`; `/login`, `/api/cron/*`, `/api/mailboxes/callback`, and future recipient endpoints stay public. The proxy is optimistic only: the `(app)` layout and every mutating handler re-check the owner because service-role writes bypass RLS.
- **Added:** `/login` under `app/(auth)/` — a single email + password card with a generic invalid-credentials message, no signup or account switching. The authenticated route group `app/(app)/` renders placeholder pages for Leads, Sequences, Finder, and Settings behind `requireOwner()`. The M0 `/spike` console now also requires the owner session in addition to its `CRON_SECRET` gate, and is kept until the day-8 sign-off.
- **Added:** The left-nav app shell (`components/app-shell/**`): icon rail that expands on hover or keyboard focus, the logo lockup revealing its wordmark only when expanded, Settings gear pinned at the bottom, a second sub-page column, and a mobile drawer. Sign-out lives on the Settings page. No shadcn/ui or TanStack Table in M1.
- **Added:** Outfit via `next/font/google` at weights 300/400/500 with `display: "swap"` and the `--font-outfit` variable on `<body>`; Tailwind v4 `@theme` tokens `--color-accent: #229dc8` and `--color-accent-hover: #1b87ae`. The M0 console's hard-coded colors are unchanged.
- **Added:** [`docs/reference/auth.md`](docs/reference/auth.md) — login and sign-out sequences, the proxy public/protected contract, the owner allowlist and authoritative check, session/cookie failure modes, the spike-gate transition, and local/production verification runbooks.
- **Added:** `supabase/migrations/20261115120000_m1_auth_hardening.sql` — revokes write privileges from `anon`/`authenticated` and keeps `SELECT` for `authenticated`. Applied to the linked project on 2026-11-15 and verified with `has_table_privilege`: authenticated SELECT only, no writes, and no anon access.
- **Why:** M1 replaces the temporary spike gate with the real single-owner login and establishes the shell, navigation, and visual identity every later milestone builds on.
- **Where:** `proxy.ts`, `lib/auth/**`, `lib/supabase/server.ts`, `lib/supabase/cookie-options.ts`, `app/(auth)/**`, `app/(app)/**`, `components/app-shell/**`, `app/layout.tsx`, `app/globals.css`, `lib/env.ts`, `package.json`, `supabase/migrations/20261115120000_m1_auth_hardening.sql`, `Core Documentation/docs/reference/auth.md`, `reference_docs.md`, `Core Documentation/CLAUDE.md`, `project_status.md`, `Core Documentation/README.md`.
- **Verified locally (2026-11-15):** `npm run lint`, `npm run typecheck`, `CI=1 npm test` (161 tests in 12 files), and `npm run build` pass. Unauthenticated pages redirect to `/login?next=...`, protected APIs return JSON 401, `/login` renders, the OAuth callback and cron stay public, and static assets serve. **Not verified:** owner/non-owner sign-in in a browser, the nav/theme interactions visually, or any production Vercel check. M1 is in progress, not done.

## 2026-11-15 — M0 merged to `main`; README moved and trimmed

- **Changed:** The M0 branch was reviewed and merged to `main` with `--no-ff` (merge commit `4dba866`) and pushed. The branch is kept locally and on `origin` at `ea6d6c7`, whose tip is an ancestor of `main`.
- **Changed:** `README.md` moved into `Core Documentation/` and now covers the project, stack, layout, documentation index, roadmap, security model, and workflow only. It no longer contains install, environment, Supabase, or application-run instructions; the setup checklist remains the setup reference.
- **Why:** The repository is single-user; the README is an overview, not a setup guide. Keeping the branch preserves the reviewed backup.
- **Where:** `main`, `Core Documentation/README.md`, `Core Documentation/CLAUDE.md`, `project_status.md`.
- **Not verified:** not deployed to Vercel; M0 production and day-8 token checks remain.

## 2026-11-15 — Pre-merge fixes: poll cursor progress and ambiguous sends

- **Fixed:** `lib/spike/check-mailbox.ts` now advances the history cursor to the last fully inspected `history.list` record, so a backlog larger than the per-run cap continues on the next poll instead of replaying the same first batch. Whole records are processed together, so the cursor can never move past a partially handled record. `listHistory` preserves record ids, and `listRecentMessageRefs` paginates.
- **Fixed:** the expired-history fallback no longer advances the cursor before the recent sweep completes. A failed or truncated sweep leaves the old cursor in place, so the next poll retries instead of silently skipping messages. The sweep is paginated up to the ref cap.
- **Fixed:** the spike console treats a lost, timed-out, or unparseable send response as "status unknown" and requires an explicit "I checked Gmail Sent" confirmation before another send. Previously a lost response looked like a definite failure, and a retry could deliver a duplicate email.
- **Fixed:** a reconciled ambiguous send now reports `persisted: false` when saving the Gmail ids fails, so the console shows its do-not-resend warning instead of success.
- **Added:** `lib/gmail/history-slice.ts` and its tests cover the record-boundary selection that gives the cursor forward progress.
- **Changed:** corrected the poll-truncation copy and a duplicated "bounces." line in the console.
- **Where:** `lib/spike/check-mailbox.ts`, `lib/gmail/client.ts`, `lib/gmail/types.ts`, `lib/gmail/history-slice.ts`, `app/spike/dashboard.tsx`, `app/api/spike/send/route.ts`, tests.

## 2026-11-15 — Automatic reply/bounce polling; M0 verified locally

- **Added:** `POST /api/cron/poll` — Supabase `pg_cron` calls it every five minutes with `Authorization: Bearer $CRON_SECRET` (constant-time check in `lib/cron/auth.ts`). It runs the shared `checkMailbox` logic (`lib/spike/check-mailbox.ts`) for every active mailbox, up to 50 new messages each, and records replies and bounces on `spike_sends`. A paused or invalid mailbox is reported without stopping the others.
- **Changed:** The `/spike` console refreshes itself every minute and on tab focus; "Check history" became "Check now" and is only a convenience. Reply and bounce tracking no longer depends on a manual click.
- **Added:** `lib/cron/auth.test.ts`; the suite is now 130 tests in 8 files.
- **Fixed:** `messages.send` is never retried automatically; ambiguous failures reconcile against Gmail by RFC 822 Message-ID and otherwise return 202 with a "status unknown, do not resend" warning. History checks that hit the message cap leave the cursor unadvanced (`truncated`). Vacation auto-replies are classified `ignore`, not `reply`. The GET unlock variant was removed so `CRON_SECRET` never appears in a URL.
- **Fixed:** local OAuth now uses the localhost redirect URI, which was registered in Google Cloud after `redirect_uri_mismatch`; the connect route refuses a mismatched redirect origin in development with an actionable error.
- **Verified locally (2026-11-15):** both mailboxes completed OAuth; a test email arrived; a reply was matched to the correct thread; a bounce was detected. Not verified on production; the day-8 check has not run.
- **Where:** `app/api/cron/poll/`, `lib/spike/check-mailbox.ts`, `lib/cron/`, `app/spike/dashboard.tsx`, `app/api/spike/*`, `README.md`, `Core Documentation/`.

## 2026-11-15 — `/git-main` merges only the newest change branch

- **Changed:** `.claude/commands/git-main.md` now merges exactly one branch: the branch named by the user, otherwise the newest unmerged local branch whose name ends in `-YYYY-MM-DD-HHMMSS` (the most recent `/git-branch` output). It no longer falls back to whichever branch is checked out, and it stops instead of guessing when no matching branch exists.
- **Why:** The normal flow is `/git-branch` immediately followed by `/git-main`; selecting the newest change branch removes the chance of merging an unrelated branch.
- **Where:** `.claude/commands/git-main.md`, `README.md`, `Core Documentation/CLAUDE.md` (Slash Commands), `project_status.md`.

## 2026-11-15 — `/git-branch` names branches after the change

- **Changed:** `.claude/commands/git-branch.md` now names branches `<change-slug>-<YYYY-MM-DD-HHMMSS>`, for example `milestone-0-2026-11-15-143205`, instead of `wip/<timestamp>`. The slug comes from the user's note or the diff, includes the milestone when applicable, and is never date-only. The command reuses a branch only when its slug matches; otherwise it asks whether to continue on the current branch or create a new one. The timestamp moves to the suffix so branches stay unique and the start time stays visible.
- **Why:** A descriptive branch name shows what the work is at a glance, while the timestamp preserves the safety and uniqueness of the old scheme.
- **Where:** `.claude/commands/git-branch.md`, `README.md`, `Core Documentation/CLAUDE.md` (Slash Commands), `project_status.md`.

## 2026-11-15 — M0 Gmail spike implemented; docs moved under `Core Documentation/`

- **Added:** The M0 Gmail connection spike. `lib/gmail/` covers OAuth (`oauth.ts`), Gmail REST calls (`client.ts`), MIME/RFC 822 construction (`mime.ts`), history expiry and de-duplication (`history.ts`), message classification (`classify.ts`), spike matching (`match.ts`), typed errors, and shared types. `lib/crypto/` covers the AES-256-GCM token envelope (`v1:<iv>:<tag>:<ciphertext>`, AAD `gatherer:refresh-token:v1`), the lazily parsed server key, and the HMAC spike-gate token. `lib/spike/` holds the gate check, the 60-second access-token cache that pauses a mailbox on `invalid_grant` or a decryption failure, and Zod schemas. `lib/supabase/` holds the service-role client and mailbox/spike-send data access.
- **Added:** Routes, all Node runtime and force-dynamic: `GET /api/mailboxes`, `GET /api/mailboxes/connect`, `GET /api/mailboxes/callback`, `GET|POST /api/spike/unlock`, `POST /api/spike/send`, `GET /api/spike/check`, `POST /api/spike/token-status`, plus the `GET /spike` console page and its client components. Everything except the OAuth callback requires an HMAC-signed `gatherer_spike` cookie derived from `CRON_SECRET`; the callback uses a 10-minute state cookie instead. `CRON_SECRET` therefore temporarily unlocks the console in M0 and is not otherwise used until the M4 cron endpoints.
- **Added:** Migration `20261115054837_m0_spike.sql` (applied to the linked project): additive `mailboxes.token_issued_at` and the temporary `spike_sends` table with owner-only RLS and a SELECT grant to `authenticated`. `spike_sends` is folded into `messages` or dropped at M4.
- **Added:** The Next.js 16.4.6 App Router scaffold: `app/`, `lib/`, `dev`/`build`/`start`/`lint`/`typecheck`/`test`/`test:watch` scripts, Tailwind v4 through Turbopack, ESLint, and Vitest using native tsconfig paths. shadcn/ui and TanStack Table are not installed; they remain planned for M1/M2.
- **Added:** 124 unit tests across 7 files covering the token cipher, spike gate, OAuth URL/response handling, MIME building, history expiry, classification, and matching. `npm run lint`, `npm run typecheck`, `npm test`, and `npm run build` pass locally.
- **Changed:** The living documents moved into `Core Documentation/` (folder name contains a space); `README.md` moved to the repository root, and a root `CLAUDE.md` shim points at `Core Documentation/CLAUDE.md`. Feature deep dives now live in `Core Documentation/docs/reference/`.
- **Added:** [`docs/reference/gmail-oauth.md`](docs/reference/gmail-oauth.md) — the first feature deep dive: OAuth sequence and redirect matrix, token envelope and key immutability, mailbox lifecycle and pause reasons, access-token cache, history cursor and 404 fallback, classifier precedence, bounce-matching rationale, spike gate, temporary schema, M4/M6 reuse, day-8 runbook, and security notes.
- **Why:** M0 is the gate before any feature work. The spike proves OAuth, send, reply detection, bounce detection, and refresh-token survival in one throwaway console.
- **Where:** `app/`, `lib/`, `supabase/migrations/20261115054837_m0_spike.sql`, `package.json`, config files, `Core Documentation/`, `README.md`.
- **Not verified:** No mailbox has completed OAuth, no test email has been sent, no reply or bounce has been observed, this code is not deployed to Vercel production, and the day-8 refresh-token check has not run. M0 is in progress, not done.

## 2026-11-15 — Next.js App Router scaffold

- **Added:** `app/layout.tsx`, `app/page.tsx`, `app/globals.css`, `next.config.ts`, `eslint.config.mjs`, `tsconfig.json`, and `dev`/`build`/`start`/`lint`/`typecheck`/`test` scripts in `package.json`. The root page redirects to `/spike`.
- **Why:** The application layer is the remaining prerequisite for M0.
- **Where:** the paths above; `README.md`, `CLAUDE.md` (Current state), `project_status.md`, `architecture.md` (then-current gaps section).

## 2026-11-15 — README added

- **Added:** `README.md` — the repository entry point: product summary, early-build status, stack, layout, environment variables, local and Supabase setup, documentation index, M0–M8 roadmap, security model, and project commands.
- **Why:** The repository had no entry point for a new session or reader; the README states plainly that feature work has not started and M0 is next.
- **Where:** `README.md`, `CLAUDE.md` (Current state), `project_status.md`.

## 2026-11-15 — Git workflow commands `/git-branch` and `/git-main`

- **Added:** `.claude/commands/git-branch.md` — stages all work, guards against credential files, secrets on added lines, and files over 5 MB, commits with a message written from the diff, and pushes to a dated `wip/<YYYY-MM-DD-HHMMSS>` branch. Reuses an existing `wip/` branch, asks before branching from unrelated work, never commits to or pushes the default branch, and never force-pushes.
- **Added:** `.claude/commands/git-main.md` — requires a clean tree, a pushed branch with no unpushed commits, and nothing already merged. Reads the full `<base>...<branch>` diff and branch history, blocking the merge on bugs, unhandled errors, secrets, or broken project invariants; runs `lint`, `typecheck`, `test`, and `build` when those scripts exist. On a clean review it fast-forwards local `<default>`, merges with `--no-ff`, pushes, and keeps the branch locally and on `origin`.
- **Why:** Restores the removed git workflow as project commands matching the current flow: a dated branch per work session and a reviewed, non-destructive merge to `main`.
- **Where:** `.claude/commands/git-branch.md`, `.claude/commands/git-main.md`, `CLAUDE.md` (Slash Commands), `project_status.md`.

## 2026-11-14 — Local git and review tooling removed

- **Removed:** `.claude/agents/code-reviewer.md`, `.claude/commands/git-acp.md`, `.claude/commands/git-branch.md`, `.claude/commands/git-main.md`, `.claude/hooks/secret-blocker.js`, `.claude/hooks/auto-code-review.js`, `.githooks/pre-commit`, and `.githooks/pre-merge-commit`. `.claude/settings.json` is empty; `/change-docs` remains the only project command.
- **Why:** Ben removed the local review and git-command tooling; the repository keeps only the documentation workflow.
- **Where:** the paths above.

## 2026-11-14 — `/git-acp` restored for tiny changes directly on main

- **Changed:** `.claude/commands/git-acp.md` — restored as the tiny-change path: stages, commits, and pushes directly to `main`/`master` for a genuinely small change (roughly ≤10 files and ≤150 lines: docs, config, tooling, one-line fixes). It refuses a non-`main`/`master` branch, a clean tree, or a secret/build artifact, and a larger diff stops unless Ben explicitly approves. It fast-forwards from `origin/<base>` before committing and never force-pushes.
- **Why:** `/git-branch` + `/git-main` is the right ceremony for feature and milestone work but overkill for a one-line docs or config change. This restores the short path with explicit size and branch guardrails.
- **Where:** `.claude/commands/git-acp.md`, `CLAUDE.md` (Slash Commands), `changelog.md`, `project_status.md`.

## 2026-11-14 — Auto Code Review is a git pre-commit/pre-merge-commit gate

- **Changed:** The gate is now a git `pre-commit`/`pre-merge-commit` hook (`.githooks/pre-commit` and `.githooks/pre-merge-commit` → `.claude/hooks/auto-code-review.js --pre-commit`), enabled with `git config core.hooksPath .githooks`. Git supplies the exact staged index, so there is no shell command parsing: `cd`, wrappers, launchers, heredocs, `-a`, pathspecs, and every shell variant behave. An unreviewed commit is blocked with its fingerprint; Claude runs `code-reviewer` over `git diff --cached`, reports the findings to Ben, and — only with no Blocker or High — runs `--mark-reviewed <fingerprint>` before retrying.
- **Changed:** The fingerprint is the staged diff plus the sorted staged paths. `AUTO_REVIEW_SKIP=1 git commit ...` and `node .claude/hooks/auto-code-review.js --mark-reviewed --force` are explicit manual overrides; `git commit --no-verify` also bypasses the hook.
- **Changed:** `/git-branch` step 3 and `/git-acp` step 5 defer to the pre-commit gate and document the marker flow.
- **Why:** reviewing after every turn spent tokens when nothing was going to be committed, and parsing shell text to find commits produced an endless edge-case surface. The commit boundary is where a review protects the output, and Git already knows the exact content.
- **Where:** `.githooks/pre-commit`, `.githooks/pre-merge-commit`, `.claude/hooks/auto-code-review.js`, `.claude/commands/git-branch.md`, `.claude/commands/git-acp.md`, `CLAUDE.md` (Conventions), `project_status.md`.

## 2026-11-14 — `/git-acp` split into `/git-branch` and `/git-main`

- **Added:** `.claude/commands/git-branch.md` — creates or reuses a feature/milestone branch, then stages everything, writes a message from the diff, commits, and pushes to that branch. Milestone branches are named `<Mn>-<Heading-In-Title-Case>` from spec §1.6 (e.g. `M2-Leads-Companies`); other work uses `feature/`, `chore/`, or `fix/` prefixes. It never commits to or pushes `main`.
- **Added:** `.claude/commands/git-main.md` — the only path to `main`. It refuses a dirty tree or a branch with nothing ahead of `main`, runs `npm run lint`, `npm test`, and `npm run build` when those scripts exist, and audits every spec §1.6 checkbox for the branch's milestone as PASS / FAIL / UNVERIFIED with evidence. Any FAIL blocks the merge. On pass it fast-forwards `main`, merges with `--no-ff`, pushes, and deletes the local and remote branch.
- **Changed:** `/git-acp` was superseded by the two commands for feature work, then restored as the tiny-change path; it no longer pushes an arbitrary checked-out branch.
- **Changed:** Both commands were hardened after their first review. `main`, `master`, and `HEAD` are refused as branch names; detached `HEAD` and origin-only branches are handled explicitly; `/git-main` requires local and `origin/<branch>` to agree and refuses unaudited local `main` commits; Code Reviewer Blocker or High findings and `Needs fixes` verdicts block the merge; lint, test, and build are tracked separately; and the remote branch is deleted only after `merge-base --is-ancestor` confirms its tip is in `main`.
- **Why:** Committing straight to `main` made every save a release. Work now lands on a branch named for its milestone, and `main` only moves after an explicit audit of the branch against the spec.
- **Where:** `.claude/commands/git-branch.md`, `.claude/commands/git-main.md`, `CLAUDE.md` (Slash Commands, Subagents), `project_status.md`.

## 2026-11-14 — Code Reviewer subagent

- **Added:** `.claude/agents/code-reviewer.md` — a read-only subagent that reviews a finished chunk with fresh eyes against the project's principles (never double-send; never email someone who replied, bounced, or unsubscribed; opens are a soft signal; nothing enters Leads without a click; swappable finder) plus the architecture and security rules. Reports ranked findings with `file:line`, the principle violated, and a concrete failure scenario; never edits.
- **Added:** "Subagents" section in `CLAUDE.md`.
- **Why:** Review should test the code against the spec's actual invariants, not general code taste, and should run before a chunk is committed.
- **Where:** `.claude/agents/code-reviewer.md`, `CLAUDE.md`, `changelog.md`.

## 2026-11-14 — Secret Blocker hook

- **Added:** `.claude/hooks/secret-blocker.js`, a `PreToolUse` hook registered in `.claude/settings.json` for `Read|Edit|Write|MultiEdit|NotebookEdit|Grep|Bash|PowerShell`. It denies reading or editing credential files (`.env`, key/keystore files, `credentials.json`, cloud credential files), writing content matching high-confidence key patterns, shell commands that name a `.env` file or dump the environment, and git commits with a credential file staged. `.env.example` / `.env.sample` / `.env.template` and the hook's own source are allowlisted.
- **Why:** Gmail refresh tokens, the Supabase service key, and the AI provider keys live in `.env`; the hook keeps them out of transcripts and commits. The hook registration uses `onFailure: "block"`, so a broken hook fails closed.
- **Where:** `.claude/hooks/secret-blocker.js`, `.claude/settings.json`, `CLAUDE.md` (Conventions).

## 2026-11-14 — `/change-docs` slash command

- **Added:** `.claude/commands/change-docs.md` — after code changes, updates `CLAUDE.md`, `project_status.md`, and `changelog.md` from the actual diff and git history. Edits are minimal, and each file keeps its own scope: timeline, snapshot, standing instructions.
- **Added:** Row and usage note in `CLAUDE.md`'s Slash Commands section.
- **Why:** Keeps the three living documents accurate without re-deriving what changed each time. `CLAUDE.md` accuracy matters most because it loads into every future session.
- **Where:** `.claude/commands/change-docs.md`, `CLAUDE.md`, `changelog.md`.

## 2026-11-14 — GitHub repository renamed to lowercase `gatherer`

- **Changed:** The GitHub repository is `benkronfeld/gatherer` (lowercase). Every push previously printed a redirect warning from the old capitalized URL; the `origin` remote and the setup entry below now use the current link.
- **Why:** GitHub redirects the old `Gatherer` path, so pushes succeeded but logged noise. Pointing at the canonical URL removes the redirect and the chance of it breaking.
- **Where:** `.git/config` (`origin` remote), `changelog.md`.
- **Note:** `supabase/config.toml`'s `project_id = "Gatherer"` is the Supabase CLI's local project label, not a GitHub reference — left unchanged on purpose.

## 2026-11-14 — `/git-acp` slash command

- **Added:** Project slash command `.claude/commands/git-acp.md` — stages all changes, writes a commit message from the diff (or from an optional argument note), commits without skipping hooks, and pushes the current branch to GitHub. Refuses to stage secrets or build output.
- **Added:** "Slash Commands" section in `CLAUDE.md` documenting the command and how to invoke it.
- **Why:** One repeatable save-and-push step instead of ad-hoc git sequences.
- **Where:** `.claude/commands/git-acp.md`, `CLAUDE.md`.

## 2026-11-14 — Documentation baseline and initial schema

- **Added:** Initial Supabase migration `20261114052317_initial_schema.sql` — all enums, tables, partial indexes, RLS on every app table, `app_owner` + `is_owner()`, SELECT-only grants for `authenticated`, and the seeded `settings` row. Source: spec §2.3, §2.5.
- **Added:** Caveman logo at `public/Gatherer Caveman Logo (1).png`.
- **Added:** `CLAUDE.md`, `architecture.md`, `changelog.md`, `project_status.md`, `reference_docs.md`.
- **Changed:** `gatherer-setup-checklist.md` marked sections A–G and verification items DONE.
- **Why:** Complete the one-time infrastructure setup and establish the documentation set before feature work.
- **Where:** `supabase/migrations/`, `public/`, repo root.
- **Open:** The migration, `public/`, and the documentation files were untracked at the time of writing.

## 2026-11-12 — Repository, Supabase, and Vercel setup

- **Added:** Supabase CLI configuration (`supabase/config.toml`, project_id `Gatherer`), `.env.example` with variable names only, `.gitignore` covering `.env`, Next.js output, Vercel, and Supabase local state.
- **Added:** Initial deploy pipeline — GitHub `benkronfeld/gatherer` → Vercel, production branch `main`; commit `5c9fd89` ("Vercel Production").
- **Changed:** Checklist records Next.js/TypeScript/Tailwind/shadcn scaffolding as complete (§G) and all accounts/keys provisioned (§A–F). The scaffold itself is **not present in the repository** as of 2026-11-14.
- **Why:** Establish hosting, database, auth, Google OAuth, and API accounts before M0.
- **Where:** `package.json` (Supabase CLI dev dependency), `supabase/config.toml`, `.env.example`, `.gitignore`.

## 2026-11-05 — Project spec baseline

- **Added:** `gatherer-project-spec.md` — MVP PRD (goals, non-goals, UX, M0–M8 milestones) and engineering design (stack, architecture, schema, API, security, AI pipeline, scheduler jobs, risks).
- **Why:** Single source of truth for product and engineering decisions before building.
- **Where:** `gatherer-project-spec.md`.
