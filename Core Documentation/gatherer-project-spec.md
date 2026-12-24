# Levyr: Project Spec (MVP)

Personal, single-user email outreach and lead-gen platform. A private alternative to Hunter.io. Never public. No multi-tenant features.

**Owner:** Ben | **Status:** Pre-build | **Last updated:** 2026-11-05

---

# Part 1: Product Requirements (Lightweight PRD)

## 1.1 Who it's for
One user: Ben. He sends outreach from his own mailboxes (personal Gmail, Lehigh Workspace) for two kinds of campaigns:
- **Networking / informational interviews** (alumni, fraternity alumni, internship contacts). Low volume, high personalization, no opt-out line.
- **B2B outreach** for side ventures. Higher volume, opt-out line on.

## 1.2 Problem
- Hunter's plan is ~$49/month, mostly paid for bundled features he doesn't use.
- He needs four things: find an email, organize leads, send sequenced follow-ups that stop when someone replies, and see what worked.
- Existing tools are built for teams and are expensive for ~200 lookups a month and ~50 sends/day per mailbox.

**Goal:** replace the subscription with API-only usage (target: well under $49/month) and own the sending, tracking and data.

## 1.3 Non-goals (MVP)
Multi-user or teams, billing, public signup, LinkedIn sequences, dashboard/home, linking companies to leads, an agentic AI companion (V2 plans a dashboard text box, §1.7), AI lead discovery, internship tracker. (See Section 1.7.)

## 1.4 Principles
1. Very simple UI: white background, black text, blue `#229DC8`, Inter font.
2. Never double-send. Never email someone who replied, bounced or unsubscribed.
3. Opens are a soft signal only. Replies are the real metric.
4. Nothing enters Leads without an explicit click.
5. Finder provider stays swappable.

## 1.5 User interactions (by area)

### Global layout
- Left nav with two main tabs: **Leads, Sequences**, plus a **Settings** (gear) icon pinned at the bottom. The desktop rail is icon-only and stays condensed; icon + name appears only in the mobile drawer.
- The Levyr icon mark (supplied by Ben) sits at the top of the left nav, icon only.
- Sub-pages appear to the right of the nav and left of the page content (e.g. under Sequences: All sequences, Inbox, Templates).
- Login: one account only. No signup screen.

### Leads
**People tab**
- Left panel: folders containing lists (e.g. folder "My Startup" > list "Info Interviews"; "Lehigh" > "Fraternity Alumni"). Lists may be unfiled and appear in their own group. Dragging a list row moves it between folders (or to and from Unfiled) and sets its place in the target; folders themselves stay top-level. Dragging a folder row reorders folders.
- Search bar filters the current list.
- **Add lead** is one dialog: Full name plus one identifier — a company domain or a LinkedIn profile URL. Clicking **Add lead** enriches the person and creates the record in the currently open list; there is no manual field form and no separate Import lead button. The server fills the remaining person columns before the single create write (see [Lead enrichment](#lead-enrichment-add-lead)): email from the finder, and company, job title, location, and LinkedIn profile from LinkedIn and/or a grounded Tavily search with DeepSeek extraction — the same stack the profile bios use. An empty field the sources do not support stays blank; nothing is guessed. Email stays optional. Existing leads are edited through the profile card's **Edit** or the inline table cells.
- Table columns: Full name, Email, LinkedIn, Company, Job title, Location, Sending status. Location is the person's current work or living city and state (for example "Boston, MA"), for in-person networking.
- Sending status is derived from the lead's latest enrollment (Not enrolled / Active / Replied / Bounced / Completed / Stopped).
- A lead can be in many lists. Email is unique across all leads when present and is optional: a contact with no verified address (for example, one reachable only on LinkedIn) can be saved and organized like any other. A lead without an email cannot be enrolled in a sequence.
- A person's contact avatar shows the person's initials on a stable pastel tone. The badge is decorative; the adjacent name carries the meaning.
- Single-click a person's name to open a **profile card**: contact avatar, name, email, company, job title, location, LinkedIn, and a three-sentence bio. Double-clicking the name still edits that cell inline. When no bio is cached, the card offers **Generate bio**, which runs one Tavily search on the name plus company (or a non-personal email domain) and one DeepSeek summary, then caches the result on the lead so later views cost nothing. The bio is professional and relevant — current role, relevant career background, and one notable work fact — and must not mention college clubs, hobbies, volunteering, or personal life; education appears only when directly relevant. Every bio is capped at 65 words / about 400 characters, so the card never grows taller than its normal content and keeps a steady margin below the bio. A bio is stored once per contact; reopening the card shows the same bio rather than regenerating it, and a deliberate **Regenerate** action can replace it. **Edit** on the card opens the existing add/edit form.

**Companies tab**
- Same folder/list/search structure (e.g. "Internships" > "Health Tech").
- "Add company" is one dialog: name plus website. Clicking **Add company** enriches the company and creates it in the open list; location and size come from a grounded Tavily search and DeepSeek extraction, and the website supplies its own discovered icon. The supplied website is the identity; an unsupported location or size stays blank. Editing an existing company still opens the full form (name, website, location, size).
- Table columns: Company name, Website, Location, Size, Custom tags.
- Tags are created inline and applied to many companies.
- Each tag may store a palette color from the folder/list palette; without one it takes a stable color derived from its id. The Custom tags cell opens the editor, and each applied tag has a "…" menu that stores its color.
- Companies are standalone in MVP (not linked to leads).
- A company's contact avatar shows an icon discovered from its website when one is available, and initials otherwise. Adding a company, or changing its website, reads the site's declared icon (apple-touch icon, SVG, or largest favicon) and stores it; an unreachable site or a page with no icon leaves the avatar on initials. A company with a website but no stored icon (including one recorded before this feature) also tries the site's conventional `/favicon.ico` before showing initials.
- Single-click a company's name to open a **profile card**: contact avatar, name, website, location, size, tags, and a three-sentence bio. When no bio is cached, **Generate bio** runs one Tavily search on the company name plus website and one DeepSeek summary, then caches the result. **Edit** on the card opens the company form.

### Lead enrichment (Add lead)
**Add lead** on the People page takes a full name and one identifier: a company domain or a LinkedIn profile URL. There is no standalone Finder page or dialog; the email finder and the Tavily/DeepSeek stack are used internally by this flow.
1. **LinkedIn profile URL.** One Tavily search finds the exact profile page (restricted to `linkedin.com`, accepting only that URL), then a grounded DeepSeek extraction reads name, company, job title, and location, with the snippet as a deterministic floor. The LinkedIn page is never fetched or scraped. When LinkedIn does not index the page by slug, one general search looks for the exact pasted URL; if it is found, its public snippet and a grounded model read fill the same fields. Generect then resolves the email by profile URL. If neither the page nor a verified email can be found, the Add returns a 422 "no public details" error instead of saving a name-only record.
2. **Company domain.** The domain's own site supplies the company name (the name the page declares, never the bare domain). One Tavily search on the quoted name plus the domain feeds a grounded DeepSeek extraction of company, job title, location, and the person's LinkedIn profile URL (accepted only when the same result ties the URL to the person and a known employer). When no profile was found, one LinkedIn-focused search locates it; its exact page then refines the fields. When the location is still empty, one location-focused search fills it if grounded. Generect then looks up the email by name and domain.
3. **Finder cache.** A name-and-domain lookup checks `found_emails` first and stores the answer (including hidden statuses) so it is never re-purchased. Only `valid` and `accept_all` addresses are used; anything else leaves the email blank. A lookup by LinkedIn handle never uses the name+domain cache, because a namesake can share both.
4. **Grounding.** Every AI value must appear in the search results that produced it, and common names or company names (Sway, Blue, Tiger) must be tied to the same result and employer. An unsupported value becomes null rather than a guess. Location is the person's current work or living city and state; a region or metro area is kept as written when no city is stated.
5. **Create timing.** Every enrichment call finishes before the one create write, so a provider failure cannot leave a half-created lead. Every provider step is best-effort except a direct LinkedIn URL with no usable public result, which returns the 422 above; the record is still created when only some fields could be filled. The lead is created only by the explicit **Add lead** click, in the open list.
6. **Bios stay on demand.** The add flow fills columns only. The three-sentence profile bio is still generated by the profile card's **Generate bio** using the same Tavily search and DeepSeek call, and is cached on the record.

### Templates (under Sequences)
- An **Add template** button sits in the top right of the page and opens the template editor (name, optional subject, body).
- The subject is optional: a template without one is for follow-up steps that reply in the previous email's thread. The Templates list shows the subject under the name, or the body's visible text when the template has none. An opener step still needs a subject.
- Table: Name, Subject, Body, open rate (computed across emails sent with that template).
- Attributes: First name, Last name, Full name, Company, Job title, Website.
- Fallback syntax: `{{first_name|there}}` (text after the pipe is used when the value is empty).
- Editor shows a live preview against a sample lead.

### Sequences
**All sequences** table: Name, Status (draft / active / finished), Progression (one segment per email step, filled by the share of that section's emails sent; a full bar reads Finished), Created, Performance (scheduled #, sent #, open rate %, reply rate %, each shown as an icon with its value), and Actions.

**New Sequence wizard (4 stages)**
1. **Audience:** select leads from lists. Audience is a snapshot at launch. Leads added to a list later are not auto-enrolled. Warnings: a lead already in an active sequence is blocked; a lead without an email address is blocked (there is nothing to send to); a lead emailed in the last 30 days shows a warning but can be re-enrolled; suppressed leads are excluded and listed.
2. **Email content:** opener (template or custom) plus "Add follow-up" blocks, each with "days after previous". Optional "Personalize with AI" per email.
3. **Preview:** step through each email rendered for each selected lead. Unresolved attributes are flagged.
4. **Settings:** sender mailbox, sending window (days and time), timezone, opt-out line toggle. Launch button.

Steps are editable only while the sequence is a draft. Once launched they are locked; changes mean creating a new sequence (pause and resume still work).

**Inbox:** replies with sender, sequence, timestamp; filter by sequence. Clicking a reply opens the full conversation thread (fetched live from Gmail) with a **Reply** composer underneath. Ben can reply to the email within Levyr:
- The reply sends from the same mailbox that sent the original, in the same Gmail thread (correct `threadId`, `In-Reply-To` and `References` headers, subject kept as "Re: ...").
- Rich-text editor with Send: bold, italic, underline, lists, links, images, and file uploads. Sent replies appear in the thread immediately.
- Manual replies carry no tracking pixel and no opt-out line, and do not count toward the mailbox's daily sequence limit.
- Replying in Gmail instead still works. Stop-on-reply behaves the same either way.

**Sequence detail pages:** clicking a sequence opens its detail view with three tabs under the header — **Overview**, **Performance**, **Engagement**. Overview shows the sender mailbox, sending days, window, timezone, audience lists, current state, and opt-out line, followed by a simple step timeline (Opener and Follow-up labels, the template name when a step has one, and the wait before each step; no email content). Performance shows the detailed counts and rates; rates are colored by value (0% red, under 50% amber, 50–99% brand blue, 100% green).

**Engagement (tab):** every contact enrolled in the sequence, one row each, and what they did — replied, only opened (with the open count when it is more than one), or not engaged at all — plus how long ago. Opens carry a "probable proxy" indicator. A draft has no enrollments, so its Engagement tab shows an empty state. There is no standalone Engagement page or nav item: the Inbox is where a reply is read and answered, and this tab only shows the signal.

### AI personalization (later version, not in MVP)
- In the wizard or template editor, "Personalize" takes a lead (name, company, title, website), runs a web-search step, and asks DeepSeek to draft or adapt an email. Ben always sees and can edit the output before launch. Nothing AI-generated is sent unreviewed. Moved out of MVP on 2026-11-23; see §1.7.

### Compliance (lightweight)
- Suppression list (email or domain) checked before every send.
- Replies containing "stop" or "unsubscribe" auto-add the sender to suppression.
- Opt-out line is a per-sequence toggle (on for B2B, off for networking).

### Settings (gear icon, bottom of left nav)
- **Mailboxes:** list of connected mailboxes with status (active / paused / disconnected). **Connect mailbox** starts Google OAuth, and each mailbox can be disconnected. Each mailbox has its own **daily send limit**, editable inline (default 50 per mailbox, no matter how many are connected). A paused mailbox (for example a revoked token) shows an alert with a Reconnect button. Clicking a mailbox's address opens a **Signature** dialog — a rich text box with bold, italic, link, and image upload — whose signature is appended to every email that mailbox sends, including Inbox replies.
- **Suppression list:** view, add (email or domain) and remove entries, with the reason shown (unsubscribe, bounce, manual).
- **Defaults:** the default daily limit applied to newly connected mailboxes, timezone, the default sending window for a new sequence (ISO weekdays, start and end time), and the min/max gap between sends (default 2-5 minutes). Each setting shows a one-line description beneath its name.

## 1.6 Milestones and "Done" definitions

**Prerequisite:** complete `gatherer-setup-checklist.md` (accounts, Supabase, Google Cloud, Vercel) before starting M0.

Each milestone is done only when every checkbox is true on the deployed (Vercel) app, not just locally.

### M0. Gmail connection spike
- [ ] Both mailboxes (personal Gmail, Lehigh Workspace) complete OAuth. The Lehigh email is known to allow OAuth. The limit is 50/day per mailbox regardless of how many are connected.
- [ ] A test email sent through the Gmail API arrives in a real inbox (not spam).
- [ ] A reply to it appears via `history.list` with the correct thread ID.
- [ ] Sending to a deliberately bad address produces a mailer-daemon message detectable in the thread.
- [ ] OAuth consent screen is "In production" and a refresh token survives more than 7 days (check on day 8).

### M1. Auth, layout, nav, theme
- [ ] Only Ben's account can log in with email and password; signups are disabled; unauthenticated requests to any page or API are rejected.
- [ ] Left nav stays icon-only (no hover expansion); the Settings gear sits at the bottom; sub-page column renders.
- [ ] Inter (a Google Font; weights 300/400/500/600/700) loads via `next/font/google`; theme color `#229DC8`; logo placeholder in place.

### M2. Leads and Companies
- [ ] Create/rename/delete folders and lists (people and companies, kept separate). Unfiled lists display.
- [ ] Add lead (full name plus a company domain or LinkedIn profile URL) and Add company (name plus website) validate with Zod, enrich the remaining fields, and save. A lead may be saved without an email. Duplicate email is rejected with a clear message.
- [ ] A lead can belong to multiple lists; tables show the specified columns; search filters live.
- [ ] Tags can be created and applied to companies; tag column renders.
- [ ] Tables stay usable with 5,000 leads (pagination or virtualization).

### M3. Templates
- [ ] CRUD for templates with an optional subject and a body; the "Add template" button in the top right opens the editor.
- [ ] All six attributes resolve; `{{attr|fallback}}` works; a missing value with no fallback is flagged in preview.
- [ ] Unit tests cover the renderer (empty values, nested pipes, unknown attributes).

### M4. Scheduler and sending engine
- [ ] `pg_cron` fires every minute and the tick endpoint rejects calls without the shared secret.
- [ ] Concurrency test: two simultaneous ticks never send the same message twice (`FOR UPDATE SKIP LOCKED`, status `sending`, Gmail message ID stored).
- [ ] Daily limit enforced per mailbox (default 50/day each, independent of how many mailboxes are connected) and changeable in Settings > Mailboxes, with the new value taking effect on the next tick; only the sequence's selected send days (weekdays or weekends); per-sequence window and timezone respected; 2-5 minute randomized gaps observed in the logs.
- [ ] Stop-on-reply: with a reply made manually from Gmail (no Levyr involvement), the next step is cancelled and the enrollment becomes `replied`.
- [ ] Bounce detection sets `bounced` and cancels remaining steps. Unsubscribe or "stop" reply adds to suppression and sets `stopped`.
- [ ] Retries: 429/5xx retried with exponential backoff, max 3 attempts; a permanently bad address marks the message `failed` and the enrollment `bounced`; revoked token pauses the mailbox (visible in UI).
- [ ] Suppression is checked immediately before every send.
- [ ] The claiming query skips a mailbox that is inside its gap, over its daily limit, or outside its send window.
- [ ] Settings page works: connect/disconnect mailboxes, edit each mailbox's daily limit, view/add/remove suppression entries, and edit defaults (timezone, send gaps).
- [ ] Open pixel records an event, flags probable proxy fetches, and ignores Ben's own views where possible.
- [ ] A lead cannot be in two active sequences (DB constraint test).

### M5. Sequences UI
- [ ] All-sequences table shows every specified column with correct numbers (verified against `messages` and `events`).
- [ ] The 4-stage wizard creates a sequence, snapshots the audience and launches. Re-enrollment warnings and blocks work as specified.
- [ ] Steps can be edited while a sequence is a draft; after launch, edits are rejected with a clear message.
- [ ] End-to-end: a 3-step sequence to 3 test addresses sends step 1, waits the configured days, and sends steps 2-3 only to non-repliers.

### M6. Inbox and Engagement
- [ ] Replies appear in Inbox within ~6 minutes of arriving; sequence filter works.
- [ ] Opening a reply shows the full thread; sending a reply from Levyr lands in the same Gmail thread (verified in Gmail and in the recipient's inbox), from the correct mailbox.
- [ ] A reply sent from Levyr is not misclassified as an incoming reply, and does not restart or alter the enrollment status.
- [ ] A failed reply send (revoked token, API error) shows an error and keeps the draft text.
- [ ] The sequence detail view has three tabs (Overview, Performance, Engagement), with the step timeline on Overview. The Engagement tab lists every contact in the sequence — who replied, who only opened, who did not engage at all — with last activity, and labels proxy-flagged opens; a draft shows an empty state.

### M7. Lead enrichment and LinkedIn import
- [ ] A name + domain lookup returns a result and stores it; repeating it costs no credit (cache hit).
- [ ] Only `valid` and `accept_all` display; others are stored but hidden.
- [ ] "Add to list" creates a lead in the chosen list; nothing is added otherwise.
- [ ] A shown result displays a three-sentence bio beneath the email, generated from one Tavily search and grounded in its results; the bio is cached and repeat lookups make no new Tavily or DeepSeek calls.
- [ ] With Tavily unavailable (no key, failed request, or no results), the email result still shows and the bio is simply omitted.
- [ ] Early spot-check of the finder's status quality (about 10 lookups) is documented; decide whether a separate Verifier call is needed. Hunter's spot-check is recorded (2026-11-19); a Generect spot-check is still owed.
- [ ] Finder calls are behind a provider interface so another vendor can be swapped in (Generect selected 2026-11-20; the Hunter adapter is kept).
- [ ] From the People page, **Add lead** accepts a full name plus a company domain or LinkedIn profile URL and creates the lead in the open list after enriching email, company, job title, location, and LinkedIn from the LinkedIn profile and/or one grounded Tavily search. Ungrounded fields stay blank, the email comes only from the finder (`valid`/`accept_all`), and no record exists until Add is clicked.
- [ ] Add lead degrades gracefully: an invalid identifier, a company URL pasted where a profile URL is expected, Tavily or DeepSeek unavailability, or a failed finder call leaves the dialog usable with an inline message and no fabricated values; partial enrichment still creates the lead, except a LinkedIn URL with no public details and no verified email, which returns a clear 422.

### M8. Writing check
The template editor and the sequence wizard's Email content stage gain a one-click copy-edit for the subject and body: fix grammar and make the writing read as natural, professional prose without changing structure, facts, links, or template attributes.

- [ ] In the template editor and on every Email-content step (Template and Custom modes), a tone picker (Formal default, Friendly, Concise) and **Check writing** produce a rewrite of the subject and HTML body with one DeepSeek call.
- [ ] The rewrite opens in a review dialog (subject and sandboxed body preview), and nothing changes until **Apply**; **Cancel** and **Check again** leave the draft as it was.
- [ ] Apply writes only changed fields. In the wizard a changed field becomes a step override, an unchanged field stays inherited, and a rewrite equal to the template restores inheritance; a blank follow-up subject stays blank and still replies in the thread.
- [ ] A rewrite that changes the HTML tag sequence, a link `href`, an image `src`, or a `{{attribute|fallback}}` token; adds unsafe markup; invents or drops a subject; introduces a URL, multi-digit number, or email address not already present; or shifts the visible length outside 50–200% is rejected with a clear message and never applied.
- [ ] With `DEEPSEEK_API_KEY`/`DEEPSEEK_MODEL` missing, the dialog shows an inline unavailable message; a provider failure shows an inline retry message; every click makes exactly one model call; the draft's subject and body never appear in logs.
- [ ] The Preview stage and the Inbox reply composer do not show the feature.

### M9. Reliability, observability, and failure-proofing
The app sends real email and tracks real replies for real networking, so silent failure is the worst outcome. M9 makes every background process prove it ran, surfaces failures inside the app, detects broken safety invariants, and provides recovery that can never resend.

- [ ] Every tick and poll run records a heartbeat (job, start, finish, outcome, counters, error). The app shows a warning banner when the tick has not succeeded for 5 minutes or the poll for 15 minutes, and a **Health** page lists the last run, last failure, duration, and counters for each job.
- [ ] The Health page shows queue state at a glance: messages due now, overdue, stuck in `sending`, waiting on `after_send_pending`, `failed` messages, stopped enrollments, paused mailboxes, and the last invariant-check result, each linking to the affected records.
- [ ] Background jobs, the poll, the pixel, and mutating API handlers write deduplicated errors to an error log (scope, code, safe message, occurrences, first/last seen, resolved) that never contains secrets, tokens, or email content. Unresolved errors appear on the Health page and can be dismissed.
- [ ] A periodic invariant check detects and reports: an active enrollment whose lead replied, bounced, or unsubscribed; a scheduled message to a suppressed address; a duplicate send for the same enrollment and step; a message scheduled in the past beyond a tolerance; an active enrollment with no scheduled next message; and rows stuck in `sending` past reconciliation. Each finding is logged, shown on the Health page, and has a unit test.
- [ ] A missed heartbeat, a failed invariant check, a paused mailbox, or repeated send failures raises one alert to Ben through a channel that does not depend on the failing component, deduplicated until acknowledged. Alerts never contain message bodies or tokens, and the in-app banner remains until acknowledged.
- [ ] Safe recovery actions exist for: requeueing a failed message only after a Gmail Sent check proves it was never sent, resetting a stuck `sending` row through reconciliation, re-running the poll from the last good cursor, reconnecting a paused mailbox, and reactivating a stopped enrollment with confirmation. Every action is audit-logged and can never resend.
- [ ] Supabase backup retention is confirmed, one restore into a scratch database is rehearsed and verified, and the steps are documented in the reliability runbook.
- [ ] Fault-injection tests cover a 5xx or timeout after a successful Gmail send, a crash between claim and send, duplicate poll delivery, concurrent ticks, an expired history cursor, a suppression race, a stale heartbeat, a stalled `after_send_pending` row, and timezone/DST boundaries for send windows and daily caps.
- [ ] `docs/reference/reliability.md` is written: every failure mode, how it is surfaced, the recovery steps, the alert thresholds, and the actions that must never be taken (manual resend, token-key rotation).
- [ ] One week on the deployed app with zero double-sends and zero missed stop-on-reply; every alert received is resolved or explained; the Health page ends the week with no unresolved invariant finding and no stale heartbeat.

### MVP complete
All of M0–M9 done, plus: 1 real sequence sent to real recipients, a week of runtime with no double-sends, no missed stop-on-reply, and monthly spend under $49 (tracked).

### Final step: public demo site (after MVP complete)
The last build step is a shareable demo for friends and recruiters. It is not part of M0–M9 and never changes the production app or data.
- [ ] A separate public deployment and shareable link opens without an owner account and shows the finished UI with fictional data.
- [ ] It cannot reach the production database, mailboxes, or any production secret; creating, breaking, or deleting the demo cannot affect production.
- [ ] Sending, mailboxes, cron, the open pixel, and opt-out are disabled; the UI clearly says the demo does not send.
- [ ] Nothing a visitor enters is stored server-side or shared; demo state is per-browser and resets.
- [ ] Add/edit/delete and navigation are explorable against fixtures; destructive or sending actions are blocked or session-local.
- [ ] The demo is `noindex` and shows a "Demo — nothing is saved or sent" notice.
- [ ] The demo can be taken down without touching the production app.

Details and the recommended architecture: [`docs/reference/demo-site.md`](docs/reference/demo-site.md).

## 1.7 Later versions (not in MVP)
- **V1:** Dashboard/home (greeting, new leads, emails sent/opened/replied, day/week/month stats by category and account), sequence visuals (active, sent today, replies, scheduled), LinkedIn sequences, linking company records to leads. The V2 agentic text box below is planned to live on this dashboard.
- **V1 — Lead heat score:** a new People-table column showing a 1–10 "hotness" score for how close the relationship is, drawn as a fire icon that grows as the score rises. The score is dynamic and replies raise it. Open questions: the starting value, how much a reply moves it, whether it decays when contact goes cold, whether opens (a soft signal) count at all, whether Ben can override it by hand, and whether it is derived from reply events on read or persisted on the lead. Heat is a relationship signal only — it never changes sequence eligibility, suppression, or who can be emailed.
- **V1 — Queue page:** a new page in the Sequences area that shows the queue of emails needing to send, so the sending pipeline can be inspected without reading the database: what is scheduled and waiting, which mailbox it will go from, when it is due, and why anything is held or blocked. Open questions: whether it is a top-level Sequences sub-page beside All sequences, Inbox, and Templates or a tab on the sequences page; whether it lists only upcoming `scheduled` messages or also sends in flight and reconciling; how much per-recipient detail to show versus a per-sequence summary; whether it is read-only or can pause/cancel one queued email; and how far ahead the window reaches. It is a read-only view of the existing `messages` queue and changes no scheduling behavior. Not part of M0–M9; nothing is built.
- **V1 — Research page:** a new page for going deeper on one lead or company and keeping what Ben learns with that record. The idea is intentionally loose: open the person or company, gather background (role, the company, recent news, people around them), and keep notes in one place instead of scattered across browser tabs. Open questions: whether it is a new top-level nav item or a tab/panel on the People and Companies records; whether it holds one rich-text note per record or a timestamped notebook of entries; which structured parts earn their place (talking points, questions to ask, background, sources) versus free-form text; whether it stores only Ben's own notes or also runs Tavily/AI research and saves the results for review; whether one research entry can cover a lead and a company together, since companies are not linked to leads in MVP; whether notes are searchable across every record; and whether notes can feed the later AI personalization feature as extra context. Notes are private working material: they are never sent in an email unless Ben copies them, and they never affect sequence eligibility, suppression, or tracking. It is not part of M0–M9 and nothing is built.
- **V1 — AI personalization (DeepSeek):** moved out of MVP on 2026-11-23 because it is more advanced than the current need. The retained requirements, if it is built later: the confirmed model ID ("deepseek-flash") is stored in `DEEPSEEK_MODEL` and a test call succeeds; "Personalize" returns a draft grounded in search results for a test lead with its sources visible; drafts are humanized by a second pass that strips common AI-writing tells (filler openers, inflated or promotional language, em dash overuse, "rule of three" lists, vague claims) and keeps the email short, plain, and in Ben's voice, built from the rules in the `humanizer` skill and spot-checked on 10 sample drafts; and output is editable and saved only on Ben's confirmation, with a timeout or an empty search degrading gracefully to the plain template. The design stays in §2.6. M7's add-lead enrichment and LinkedIn import already use the same Tavily → DeepSeek plumbing.
- **V1 — API usage page:** a read-only page that shows how much each paid API is being used, so cost and capacity can be checked without opening every provider dashboard. Per provider: DeepSeek (calls, input/output tokens, estimated cost), Tavily (searches and credits, basic versus advanced), and Generect (lookups, valid results, estimated spend); optionally the surrounding platform counters (Gmail sends, Supabase, Vercel). It shows the current month with trailing history (day/week/month), the $49/month target as a budget line, and a breakdown by feature — Finder bio, LinkedIn import, People/Companies profile bios, table Autofill, the writing check, and AI personalization if it exists — so it is clear which feature drives the spend. Open questions: whether each provider's usage API exposes these numbers or the app counts its own calls around the adapters (`lib/ai/deepseek.ts`, `lib/providers/tavily.ts`, `lib/finder/provider.ts`) with a feature tag passed at the call site; whether every call is recorded in a new `api_usage` ledger or only aggregated counters are kept; whether the figures are estimated from local counters or reconciled with provider billing; how much history is retained and whether a monthly snapshot table is written; whether Gmail/Supabase/Vercel belong on this page or the Admin page; and whether it is a top-level page or a tab under Settings. It is read-only: no key, plan, or billing state changes, and no prompt, email body, or secret is ever logged. It is separate from M9's Health page (whether jobs ran) and from the Admin page's configuration half (keys and accounts); if both ship, Admin owns plans/keys/accounts and this page owns consumption detail. Not part of M0–M9; nothing is built.
- **V1 — Intelligence page:** a top-level working view over every lead, built to answer "who should I warm next, and how?" It combines the signals the app already has — heat score, replies and opens (opens are a soft signal), last contact, sequence status, priority, location, tags and lists, the profile bio, research notes, and the next scheduled email — into one ranked, filterable roster instead of reading each list and sequence separately. Suggested shape: segments (hot/engaged, warming, cooling, cold, needs research, do-not-contact/suppressed), a per-lead intelligence panel with the engagement timeline, latest reply, bio, notes, and a suggested next action (follow up now, wait until a date, research first, leave alone), and a warm-up-plan view grouping contacts by goal or cadence that warns when someone is being over-messaged. The ranking is advisory only: it never enrolls, sends, suppresses, or changes sequence eligibility, and suppressed or replied contacts are never suggested for outreach; nothing is emailed without the existing explicit sequence or reply actions. It would use the V1 lead heat score as its ranking signal and is the natural home for the V1 Research page's notes (Research stays the deep dive on one record; Intelligence is the overview across records); if the later Dashboard/home idea is built, Intelligence likely replaces it rather than sitting beside it. Open questions: a top-level nav section or a tab under Leads/Sequences; what makes a contact "warm" and the exact ranking formula; whether next-action suggestions come from a rules-only model of the signals or from grounded Tavily → DeepSeek advice shown for review (never auto-sent), and what that costs; whether suggestions are per-contact tasks or just a sorted list; how companies fit, since companies are not linked to leads in MVP; how often scores recompute and whether they persist or are derived on read; whether Ben can set relationship goals and cadence; whether notes are captured inline on this page or only in the Research page; and how leads that belong to no list are handled. It reads the existing tables; any new table would only persist scores, notes, or settings, never tracking or eligibility. Not part of M0–M9; nothing is built.
- **V1 — Admin page (Settings):** a Settings page that puts everything about running the account in one place, so cost and configuration can be answered without opening five provider dashboards. Two halves. **Billing and spend:** every paid service the app depends on — DeepSeek, Tavily, the finder vendor (Generect today), Supabase, Vercel, and the Google Workspace mailbox — with its plan, what it is used for, the current month's spend or usage, and a link out to that provider's own billing page. **Keys and account:** which API keys and connections are configured (presence and last-checked state only — a secret value is never shown or returned by the API), a test button per provider that makes one minimal call and reports the result, the owner/admin account (the single `auth.users` row behind `is_owner()`), both connected Gmail mailboxes and their token age, and whether `TOKEN_ENCRYPTION_KEY` is set. Open questions: whether spend comes from each provider's usage or billing API, is entered by hand once a month, or is estimated from counters the app already records (finder lookups, Tavily searches, DeepSeek calls, emails sent); which of those sources actually expose usage without a paid tier; whether the page stores a monthly snapshot table so history and a trend exist, or reads live and shows only the current month; whether the $49/month MVP target appears as a budget bar; whether a provider can be disconnected or a key changed from here (writing secrets from the browser is tempting and probably wrong — env vars stay in Vercel and the page only reports); whether the admin account half does anything beyond what Settings already shows, since the app is single-user and "admin" is only Ben; and where it sits among Settings' sub-pages (a Settings tab beside Mailboxes, Suppression, and Defaults, or a standalone page). It is read-only reporting plus provider test calls: no plan, key, or billing change happens in the app, and it is separate from M9's Health page, which is about whether jobs ran, not what they cost. If the separate V1 API usage page ships, that page owns the per-provider consumption detail while this one keeps plans, keys, and account state. Not part of M0–M9; nothing is built.

- **V2 — Agentic AI text box (dashboard):** the agentic capability is entered from a text box on the dashboard instead of a small chatbot-style agent floating on every page. Ben types a plain-language request ("draft a follow-up for everyone who replied this week", "find ten fintech leads", "which lists have gone cold?") and the agent plans and acts across the app, reporting what it did. This replaces the earlier bottom-right companion idea; the dashboard itself is a V1 idea and is not built yet, so there is currently no agent surface. Open questions: what the agent may do (read-only analysis, propose drafts, create/edit leads and lists, launch sequences) and which actions always require an explicit confirmation; whether it shows a plan before acting, streams progress, or runs as a background task with a log; which tools it may call — it must go through the same owner-gated APIs and preserve every invariant (never bypass suppression, never double-send, never email without Ben's explicit approval, opens stay soft, nothing enters Leads without a click); whether it keeps conversation history and for how long; how cost is controlled (DeepSeek calls plus Tavily searches, under the $49/month target and visible on the V1 API usage page); whether it becomes the only AI entry point or sits alongside the existing one-shot bios, Autofill, and writing check; whether the dashboard is the only surface or it also opens from a command shortcut; how it receives context (a lead, company, list, or sequence); and how partial actions and failures are reported and undone. Not part of M0–M9; nothing is built.
- **V2 (other):** AI lead/company discovery, signals, internship tracker, more integrations with other apps and software.

## 1.8 Open items (non-blocking)
1. **Finder price:** Hunter requires a paid plan before it issues an API key (its standard plans start at $49/month), so the finder moved to Generect on 2026-11-20. Generect bills only when a valid email is found, and its per-email price falls with lifetime spend. Confirm the current tier price and run the 10-lookup status spot-check. The finder stays swappable.
2. **Lehigh OAuth:** resolved. The Lehigh email allows OAuth, so both mailboxes are used. M0 still confirms it end to end.
3. **DeepSeek model ID:** resolved. Confirmed as "deepseek-flash" (stored in `DEEPSEEK_MODEL`; the API also accepts `deepseek-v4-pro`).
4. **Web-search provider:** resolved. Tavily for the AI "research" step and Finder bios. Free tier is 1,000 credits/month (basic search = 1 credit, advanced = 2); pay-as-you-go is $0.008/credit. At ~200 personalized leads plus ~200 first-time bio lookups/month this stays inside the free tier.

---

# Part 2: Engineering Requirements / Design (Lightweight EDD)

## 2.1 Tech stack (declared)

| Layer | Choice |
|---|---|
| Language | TypeScript everywhere |
| Frontend | Next.js (App Router), React, Tailwind CSS, shadcn/ui, TanStack Table |
| Fonts/theme | Inter (Google Font; 300, 400, 500, 600, 700) via `next/font/google`; white background, black text, accent `#229DC8` |
| Backend | Next.js route handlers (no separate server) |
| Validation | Zod (shared schemas for forms and API) |
| Database | Supabase Postgres, Row Level Security on; server-side writes via service role |
| Scheduler/queue | Supabase `pg_cron` + `pg_net`; Postgres tables are the queue |
| Authentication | Supabase Auth, email + password login restricted to Ben's account (signups disabled, allowlist check in middleware) |
| Hosting | Vercel (app + endpoints Supabase calls) |
| Email sending/reading | Gmail API via OAuth (scopes: `gmail.send`, `gmail.readonly`, plus `gmail.modify` only if labeling is added) |
| Email finding | Generect API (Add lead email lookup), behind a provider interface |
| AI | DeepSeek ("deepseek-flash") via the Vercel AI SDK, plus a Tavily web-search step feeding the model |
| Secrets at rest | Gmail refresh tokens encrypted (AES-256-GCM, key in env) |

Why this shape: Vercel's free cron runs once a day, so Supabase owns scheduling. Vercel only hosts the code that Supabase calls.

## 2.2 System architecture

```
Browser (Next.js UI)
   │  Supabase Auth session
   ▼
Vercel: Next.js route handlers ───────────────► Supabase Postgres
   ▲        │        │        │                    ▲   (queue, data, RLS)
   │        │        │        └─► Generect API     │
   │        │        └─► DeepSeek (+ Tavily)       │
   │        └─► Gmail API (send, history.list)     │
   │                                               │
   └── POST /api/cron/* (shared secret) ◄── pg_cron + pg_net (every minute / every 5 min)

Recipient's email client ──► GET /api/t/o/{token}.png (open pixel)
Recipient ──► GET /u/{token} (optional opt-out link)
```

### Sending flow
1. On launch, the server creates `enrollments` (snapshot) and the first `messages` row per enrollment with `scheduled_at` inside the send window.
2. Every minute `pg_cron` calls `/api/cron/tick`.
3. Tick (one DB transaction for claiming): pick due `messages` (`status='scheduled'`, normally at least two minutes past `scheduled_at`), honoring each mailbox's daily cap, send-day and end-exclusive window rules and the per-mailbox next-allowed-send time. The two-minute hold is an automatic review window: a message is normally not claimed until it has been due for at least two minutes, so the owner can read the scheduled email in the sequence's Engagement tab before it leaves; in the final two minutes of the window the wait shortens to the time remaining so a late message still sends that day. Claim with `FOR UPDATE SKIP LOCKED` and set `sending`. In the same transaction, set the mailbox's `next_send_not_before = now() + random(2..5 min)` so a second tick cannot claim another message for that mailbox.
4. Before sending, re-check live: fetch the Gmail thread (if one exists) for replies or bounces; check `suppression`; check enrollment still `active`. If any check fails, cancel remaining steps and update the status.
5. Render template (attributes, fallbacks, optional opt-out line, tracking pixel), send through Gmail API, store `gmail_message_id` and `thread_id`, set `sent`. A **custom follow-up step with a blank subject** replies in the thread of the enrollment's most recent sent email: it reuses that email's rendered subject and passes its `threadId`, `In-Reply-To`, and `References`. A follow-up with its own subject, and every opener, starts a new thread. Only a follow-up may omit the subject — a custom follow-up, or a template with no subject — and its body is still required. The opener always needs a subject, from the template or from the step's subject field.
6. Create the next step's `messages` row (`scheduled_at = sent_at + days_after_previous`, moved to the next valid send day/window).
7. Failures: 429/5xx back off exponentially (max 3 attempts); a permanent bad-address failure marks the message `failed` and the enrollment `bounced`; auth revoked sets mailbox `paused` and halts its queue.
8. Crash safety: rows stuck in `sending` longer than 10 minutes are reconciled by searching Gmail (Sent) for the stored RFC822 `Message-ID` header before any retry, so a crash after send never causes a second send.

### Reply/bounce polling
`pg_cron` every 5 minutes calls `/api/cron/poll`. For each active mailbox, call `history.list` from the stored `history_id`, match new messages to known `thread_id`s (ignoring messages sent from our own mailboxes, including replies sent from Levyr or Gmail), classify (reply / bounce from mailer-daemon / stop-unsubscribe by keyword), write `events`, update enrollments, add suppression where applicable, then store the new `history_id`. If Gmail returns 404 for an expired history ID, fall back to a full sync of recent threads for active enrollments.

### Open tracking
Each message has a random `tracking_token`. The pixel endpoint records an `events` row and returns a 1x1 transparent GIF. Probable-proxy flag if the fetch occurs within a few seconds of send, or the user agent matches known proxies (Google image proxy, Apple Mail privacy). Own views are ignored when the request carries Ben's session cookie or his known IP/UA. Base URL comes from `PIXEL_BASE_URL` (starts on `vercel.app`; custom domain only if deliverability or tracking has problems).

## 2.3 Database schema

Postgres (Supabase). All tables have `id uuid primary key default gen_random_uuid()`, `created_at timestamptz default now()`. RLS enabled on all tables with a policy allowing only Ben's `auth.uid()`; the server uses the service role for writes.

```sql
-- Enums
create type list_type as enum ('leads','companies');
create type mailbox_status as enum ('active','paused','disconnected');
create type sequence_status as enum ('draft','active','completed');
create type enrollment_status as enum ('active','replied','bounced','completed','stopped');
create type message_status as enum ('scheduled','sending','sent','failed','cancelled');
create type event_type as enum ('open','reply','bounce','unsubscribe');

-- Settings (single row)
create table settings (
  id int primary key default 1 check (id = 1),
  default_daily_cap int not null default 50,   -- applied to each newly connected mailbox
  timezone text not null default 'America/New_York',
  min_gap_seconds int not null default 120,
  max_gap_seconds int not null default 300,
  default_window_days int[] not null default '{1,2,3,4,5}',  -- new sequence's send days
  default_window_start time not null default '09:00',
  default_window_end time not null default '17:00',
  default_template_id uuid references templates(id) on delete set null  -- UNUSED: the first template row is the default
);

-- Sending
create table mailboxes (
  id uuid primary key default gen_random_uuid(),
  address text unique not null,
  refresh_token_enc text not null,
  status mailbox_status not null default 'active',
  daily_cap int not null default 50 check (daily_cap >= 0),   -- per-mailbox limit, editable in app
  signature text,                                             -- HTML signature appended to sends
  history_id text,
  next_send_not_before timestamptz,
  created_at timestamptz default now()
);

create table templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  subject text,                       -- nullable: follow-ups may reply in thread
  body text not null,
  position integer,                   -- Templates-page order; first row is the default
  created_at timestamptz default now()
);

create table sequences (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  status sequence_status not null default 'draft',
  mailbox_id uuid references mailboxes(id),
  window_days int[] not null default '{1,2,3,4,5}',   -- ISO weekdays
  window_start time not null default '09:00',
  window_end time not null default '17:00',
  timezone text not null default 'America/New_York',
  include_optout boolean not null default false,
  launched_at timestamptz,
  created_at timestamptz default now()
);

create table sequence_steps (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references sequences(id) on delete cascade,
  position int not null,
  template_id uuid references templates(id),
  subject_override text,
  body_override text,                 -- used when AI-personalized or customized
  days_after_previous int not null default 0,
  unique (sequence_id, position)
);

-- People and companies
create table folders (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type list_type not null
);

create table lists (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type list_type not null,
  folder_id uuid references folders(id) on delete set null   -- nullable: unfiled allowed
);

create table leads (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email citext unique,                 -- optional: null for a LinkedIn-only contact
  linkedin_url text,
  company text,                        -- plain text in MVP
  job_title text,
  location text,                       -- current city and state, for in-person networking
  created_at timestamptz default now()
);

create table lead_list_members (
  lead_id uuid references leads(id) on delete cascade,
  list_id uuid references lists(id) on delete cascade,
  primary key (lead_id, list_id)
);

create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  website text,
  location text,
  size text,
  created_at timestamptz default now(),
  logo_url text                       -- website icon; null = initials avatar
);

create table tags (
  id uuid primary key default gen_random_uuid(),
  name text unique not null,
  color text                          -- nullable palette name; null = id-hash color
);

create table company_tags (
  company_id uuid references companies(id) on delete cascade,
  tag_id uuid references tags(id) on delete cascade,
  primary key (company_id, tag_id)
);

create table company_list_members (
  company_id uuid references companies(id) on delete cascade,
  list_id uuid references lists(id) on delete cascade,
  primary key (company_id, list_id)
);

-- found_emails (email lookup cache)
create table found_emails (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  domain text not null,
  email text,
  hunter_status text,                  -- valid | accept_all | unknown
  provider text not null default 'hunter',
  bio text,                            -- 3-sentence bio generated from Tavily results
  bio_sources jsonb,                   -- Tavily result URLs the bio is grounded in
  bio_generated_at timestamptz,
  looked_up_at timestamptz default now()
);
create unique index found_emails_lookup
  on found_emails (lower(full_name), lower(domain), provider);

-- Engine
create table enrollments (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references sequences(id) on delete cascade,
  -- Nullable: cleared when the lead is deleted. A BEFORE DELETE guard on leads
  -- refuses only while a non-completed sequence has a sending/sent message for
  -- the lead; uncontacted draft/active audience holds are removed with the lead,
  -- so a deleted lead only ever leaves history behind in a completed sequence.
  lead_id uuid references leads(id) on delete set null,
  status enrollment_status not null default 'active',
  current_step int not null default 0,
  created_at timestamptz default now()
);
-- A lead cannot be in two active sequences
create unique index one_active_enrollment_per_lead
  on enrollments(lead_id) where status = 'active';

create table messages (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references enrollments(id) on delete cascade,
  step_id uuid not null references sequence_steps(id),
  scheduled_at timestamptz not null,
  status message_status not null default 'scheduled',
  attempts int not null default 0,
  next_attempt_at timestamptz,
  rfc822_message_id text,
  gmail_message_id text,
  thread_id text,
  tracking_token text unique not null,
  rendered_subject text,
  sent_at timestamptz,
  error text
);
create index messages_due on messages(scheduled_at) where status = 'scheduled';

create table events (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references messages(id) on delete cascade,
  enrollment_id uuid references enrollments(id) on delete cascade,
  type event_type not null,
  occurred_at timestamptz not null default now(),
  snippet text,                        -- replies only
  probable_proxy boolean default false -- opens only
);

-- Replies Ben sends from the Inbox (separate from sequence messages; no cap, no pixel)
create table manual_replies (
  id uuid primary key default gen_random_uuid(),
  mailbox_id uuid not null references mailboxes(id),
  enrollment_id uuid references enrollments(id) on delete set null,
  thread_id text not null,
  gmail_message_id text,
  body text not null,
  status text not null default 'sent',   -- sent | failed
  error text,
  sent_at timestamptz default now()
);

-- When the owner last opened an Inbox thread; later replies are unread
create table inbox_reads (
  thread_id text primary key,
  read_at timestamptz not null default now()
);

create table suppression (
  id uuid primary key default gen_random_uuid(),
  email citext,
  domain text,
  reason text not null,                -- unsubscribe | bounce | manual
  created_at timestamptz default now(),
  check (email is not null or domain is not null)
);
```

Notes:
- Lead "sending status" is derived from the latest enrollment, never stored.
- Inbox unread state (additive, `inbox_reads`): the Inbox nav badge counts replies whose `occurred_at` is later than their thread's `read_at`; a thread never opened counts as unread. Loading a conversation upserts `read_at = now()`, so opening clears its replies and a later reply turns the thread unread again. This is app-local state and never marks the Gmail thread read.
- Per-recipient edits (M5 extension, additive): `sequence_step_overrides` stores a draft-only subject/body for one `(sequence, step position, lead)`. The claim coalesces it over the step's template/override, and a blank field falls back to the step on its own. Rows are written only from the wizard's Preview stage; when steps are removed, `remap_sequence_step_overrides()` deletes the removed step's overrides and shifts the surviving ones down with their steps, and a trailing cleanup removes positions past the new end.
- Daily cap is per mailbox: count of that mailbox's `messages` (via sequence → mailbox) with `status='sent'` and `sent_at` on today's date in `settings.timezone`, compared against `mailboxes.daily_cap`.
- Claiming query (inside the tick). It only returns a message whose enrollment and sequence are active and unpaused, whose mailbox is active and past its gap, that has been due for at least two minutes (the review window) — except in the final two minutes of the send window, where the wait shortens to the time remaining so a late message still sends that day — that has no pending retry, that falls inside the sequence's selected send days and end-exclusive send window, and whose mailbox is under its daily limit. The current definition is `20261201160000_message_review_delay.sql` as amended by `20261202140000_message_review_window_end.sql`:

```sql
with candidate as (
  select m.id, m.scheduled_at, mb.id as mailbox_id, s.include_optout,
         s.timezone, s.window_days, s.window_start, s.window_end, /* … */
  from messages m
  join enrollments e on e.id = m.enrollment_id and e.status = 'active'
  join sequences s  on s.id = e.sequence_id and s.status = 'active'
                   and s.paused_at is null
  join mailboxes mb on mb.id = coalesce(m.mailbox_id, s.mailbox_id)
                   and mb.status = 'active'
  /* joins: step, lead, settings, template, recipient override */
  where m.status = 'scheduled'
    and (
      m.scheduled_at <= now() - interval '2 minutes'
      or (
        m.scheduled_at <= now()
        and s.window_end - (now() at time zone s.timezone)::time
            <= interval '2 minutes'
      )
    )
    and (m.next_attempt_at is null or m.next_attempt_at <= now())
    and (mb.next_send_not_before is null or mb.next_send_not_before <= now())
    and extract(isodow from (now() at time zone s.timezone))::int
        = any (s.window_days)
    and (now() at time zone s.timezone)::time >= s.window_start
    and (now() at time zone s.timezone)::time < s.window_end
    and (
      select count(*)
      from messages sm
      where sm.mailbox_id = mb.id
        and sm.status = 'sent'
        and (sm.sent_at at time zone (select timezone from settings))::date
          = (now() at time zone (select timezone from settings))::date
    ) < mb.daily_cap
  order by m.scheduled_at, m.id
  limit 1
  for update of m, mb skip locked
)
update messages m
set status = 'sending', attempts = m.attempts + 1, claimed_at = now(),
    mailbox_id = c.mailbox_id, rfc822_message_id = /* … */
from candidate c
where m.id = c.id
returning /* … */;
```

- **M9 (planned) reliability tables:** `cron_runs` (job, start/finish, outcome, counters, safe error), `app_errors` (scope, code, safe message, occurrences, first/last seen, resolved), and `recovery_actions` (action, target, detail, outcome, timestamp). They are additive, touch no existing table, and are designed in [`docs/reference/reliability.md`](docs/reference/reliability.md); the DDL lands with the M9 migration.

## 2.4 API design

All `/api/*` routes require a valid Supabase session unless marked otherwise. All inputs validated with Zod.

**Auth / mailboxes**
- `GET /api/mailboxes` list, with status
- `GET /api/mailboxes/connect` start Google OAuth
- `GET /api/mailboxes/callback` OAuth callback; encrypt and store refresh token
- `DELETE /api/mailboxes/:id` disconnect

**Leads / companies**
- `GET|POST /api/folders`, `PATCH|DELETE /api/folders/:id`
- `GET|POST /api/lists`, `PATCH|DELETE /api/lists/:id`
- `GET|POST /api/leads` (GET query: `list_id`, `q`, pagination). POST takes `{ full_name, identifier, list_ids }`, where `identifier` is a company domain or a LinkedIn profile URL: it enriches the person (see [Lead enrichment](#lead-enrichment-add-lead)) and returns `{ lead }`; duplicate email is 409, and a LinkedIn URL with no public details and no verified email is a 422. `PATCH|DELETE /api/leads/:id`
- `POST /api/lists/:id/members` / `DELETE /api/lists/:id/members/:memberId`
- `GET|POST /api/companies` (GET query: `list_id`, `q`, pagination). POST takes `{ name, website, list_id }`: it fills the grounded location and size and returns `{ company }`. `PATCH|DELETE /api/companies/:id`
- `POST /api/leads/:id/bio` and `POST /api/companies/:id/bio` return `{ bio, sources }`: the cached three-sentence bio, or one generated with a single Tavily search and a single DeepSeek call and cached on the record. A provider failure returns `{ bio: null }` and saves nothing, so the profile can offer Generate again.
- Every enrichment value must be grounded in the search result that produced it, and anything not supported stays `null`; a company or non-LinkedIn URL where a profile URL is expected is rejected with an inline message.
- `GET|POST /api/tags`, `PATCH /api/tags/:id` (color), `POST|DELETE /api/companies/:id/tags`

**Templates**
- `GET|POST /api/templates`, `PATCH|DELETE /api/templates/:id`
- `POST /api/templates/preview` (template + sample lead, returns rendered subject and body, flags unresolved attributes)

**Sequences**
- `GET|POST /api/sequences`, `GET|PATCH /api/sequences/:id`
- `PUT /api/sequences/:id/steps` (replace ordered steps; draft sequences only, rejected after launch)
- `POST /api/sequences/:id/preview` (render every step for every audience lead)
- `POST /api/sequences/:id/launch` (snapshot audience, create enrollments and first messages; returns blocked and warned leads)
- `POST /api/sequences/:id/pause|resume`
- `GET /api/inbox?sequence_id=` replies
- `GET /api/inbox/unread` unread reply count for the nav badge
- `GET /api/inbox/threads/:threadId` full conversation, fetched live from Gmail
- `POST /api/inbox/threads/:threadId/read` marks the conversation read and returns the new unread count
- `POST /api/inbox/threads/:threadId/reply` `{ body }` sends a reply in-thread from the original mailbox and records it in `manual_replies`
- `GET /api/engagement?sequence_id=` contacts who engaged

**Lead enrichment (internal)**
- The finder provider and the Tavily/DeepSeek extraction are used inside `POST /api/leads` (and `POST /api/companies`); there is no Finder search/bio/add API or page. The provider stays behind `EmailFinderProvider`, and email lookups are cached in `found_emails` (only `valid`/`accept_all` used).

**AI**
- `POST /api/ai/personalize` `{ lead_id | lead, template_id?, instructions? }` runs search, calls DeepSeek, returns draft and sources. Does not save.

**Settings**
- `GET|PATCH /api/settings` (default daily cap for new mailboxes, gaps, timezone, and the default send-window days/times for new sequences)
- `PATCH /api/mailboxes/:id` `{ daily_cap?, signature? }` change a mailbox's daily limit or signature
- `GET|POST|DELETE /api/suppression`
- **M9 (planned):** `GET /api/health` for the Health page and banner, plus owner-gated recovery endpoints; the Health page is recommended under Settings. Alert transport is an optional owner-only webhook (`ALERT_WEBHOOK_URL`), independent of Gmail.

**Machine endpoints (no session; protected otherwise)**
- `POST /api/cron/tick` header `Authorization: Bearer $CRON_SECRET`; called by `pg_net`
- `POST /api/cron/poll` same auth; reply/bounce polling
- `GET /api/t/o/:token.png` open pixel (public by design, token-keyed, returns GIF always, never leaks data)
- `GET /u/:token` optional opt-out page; adds to suppression

## 2.5 Security
- Refresh tokens encrypted with AES-256-GCM; key only in env.
- RLS on every table; service-role key server-side only, never shipped to the client.
- Cron endpoints compared with constant-time secret check.
- Supabase signups disabled; middleware verifies the session email equals `OWNER_EMAIL`.
- No secrets in the repo; `.env` git-ignored (add it to `.gitignore`; create-next-app only ignores `.env*.local` by default); `.env.example` committed.
- Tracking tokens are random and unguessable; pixel endpoint rate-limited.

## 2.6 AI design (personalization, profile bios, lead enrichment, LinkedIn import)
AI personalization is a later version, not in MVP (moved out on 2026-11-23; §1.7). The writing check is an MVP milestone (M8). The add-lead enrichment and LinkedIn import below are in M7 and already use the same Tavily → DeepSeek plumbing.
- Vercel AI SDK with a DeepSeek provider; model ID read from `DEEPSEEK_MODEL` (confirmed: "deepseek-flash").
- Pipeline: build query from lead (name, company, title) → Tavily search (basic depth by default) → top results trimmed → prompt with template + results + tone instructions → **humanize pass** (second DeepSeek call using a prompt derived from the `humanizer` skill's rules; must not add or drop facts) → return draft plus source URLs.
- Guardrails: draft is never auto-sent; do not invent facts not present in sources; if search returns nothing, fall back to the plain template and say so.
- Profile bios: the People and Companies profile cards use one Tavily search plus one DeepSeek summary, with exactly three sentences about the person or company grounded only in the Tavily results; no invented facts. Generated on an explicit **Generate bio** click and cached on the record, so later views are free.
- Lead add enrichment: a direct LinkedIn profile URL runs one exact-page Tavily search (falling back to one general search for the exact URL when LinkedIn does not index the slug) and a grounded DeepSeek extraction, with the snippet as a deterministic floor; a company domain runs one general search plus a DeepSeek extraction, a LinkedIn-profile discovery search when needed, and a location-focused fallback. Only values present in the returned results are used; anything missing is `null` and stays blank. The LinkedIn page is never fetched or scraped. Email is a separate finder call (by profile URL or by name and domain). No auto-save; nothing is created without the explicit Add click.
- Writing check (M8): one DeepSeek JSON call with tone-specific instructions rewrites the subject and HTML body; no web search is involved. A pure server guard enforces that the HTML tag sequence, link `href`s, image `src`s, `{{attribute|fallback}}` tokens, and facts are unchanged (no new URLs, multi-digit numbers, or email addresses), rejects unsafe markup and wholesale length changes, and never invents a blank follow-up subject. The rewrite is reviewed in a dialog and applied only on Apply; one click is one call.

## 2.7 Services, environment variables and scheduler jobs

One-time setup (accounts, project configuration, exit criteria) lives in `gatherer-setup-checklist.md` and must be completed before M0. This section lists what the app depends on.

### Services in use

| Service | Used for |
|---|---|
| Supabase | Postgres, Auth, and the `pg_cron` / `pg_net` scheduler. Required extensions: `pg_cron`, `pg_net`, `citext`, `pgcrypto` |
| Vercel | Hosting the app and the endpoints Supabase calls |
| Google Cloud | Gmail API and OAuth client |
| Generect | Email lookup for Add lead and LinkedIn import; the Hunter adapter is kept as a dormant fallback |
| DeepSeek | LinkedIn import field extraction (MVP) and AI personalization (later version) |
| Tavily | Web search for Add lead enrichment, LinkedIn import, and profile bios (MVP), and the AI research step (later version) |

### Environment variables (Vercel production and `.env`)

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Client Supabase access |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only DB writes |
| `OWNER_EMAIL` | The one allowed login |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Gmail OAuth |
| `TOKEN_ENCRYPTION_KEY` | 32-byte key for refresh token encryption |
| `CRON_SECRET` | Shared secret for cron endpoints |
| `PIXEL_BASE_URL` | Tracking pixel base (starts on `vercel.app`) |
| `GENERECT_API_KEY` | Add lead email lookup (Generect); `HUNTER_API_KEY` is read only if the Hunter adapter is selected |
| `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL` | LinkedIn import field extraction; AI personalization (later version) |
| `TAVILY_API_KEY` | Add lead enrichment, LinkedIn import, profile bios, and the AI research step (later version) |

### Scheduler jobs
Created in Supabase after the app is deployed. `CRON_SECRET` and the app base URL are stored in Supabase Vault so the SQL can reference them.

```sql
select cron.schedule('gatherer-tick', '* * * * *', $$
  select net.http_post(
    url := '<APP_URL>/api/cron/tick',
    headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>')
  );
$$);

select cron.schedule('gatherer-poll', '*/5 * * * *', $$
  select net.http_post(
    url := '<APP_URL>/api/cron/poll',
    headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>')
  );
$$);
```

## 2.8 Build order
Before step 0: complete `gatherer-setup-checklist.md`.

0. Gmail connection spike (do first)
1. Auth, layout, left nav, Inter and theme
2. Leads and Companies
3. Templates
4. Scheduler and sending engine, plus the Settings page (mailboxes, daily limits, suppression list)
5. Sequences
6. Inbox and Engagement
7. Lead add enrichment: name plus a company domain or LinkedIn profile URL, filled from LinkedIn and/or Tavily and the finder
8. Writing check (DeepSeek): tone-based grammar and wording rewrite in the template editor and the wizard's Email content stage, with the preservation guard and review/Apply dialog
9. Reliability, observability, and failure-proofing (heartbeats, Health page, error log, invariant checks, alerts, recovery, backups, runbook)

DeepSeek personalization is not in the MVP build order; it is a V1 later-version item (§1.7). After step 9 and MVP acceptance, the final separate step is the public demo site.

## 2.9 Risks and mitigations

| Risk | Mitigation |
|---|---|
| Deliverability from a new `vercel.app` pixel domain | Start there; move to a custom domain only if opens or inbox placement suffer |
| Apple/Gmail proxies inflate opens | Treat opens as soft; flag probable proxies; judge by replies |
| Double-send after a crash | `SKIP LOCKED` claim, stored message IDs, Gmail Sent reconciliation before retry |
| Finder cost higher than expected | Cache every lookup; provider interface keeps the finder swappable |
| LinkedIn scraping or Terms-of-Service exposure | Never fetch or automate LinkedIn. The add flow uses Tavily search results seeded by the pasted profile URL (or a general search for the name and domain) and leaves ungrounded fields blank; one exact-page search per explicit Add click |
| Google token revocation | Mailbox goes `paused` with a UI alert; queue halts instead of failing silently |
| Bulk sending from a personal account | Per-mailbox daily limit (default 50), selected send days (weekends optional), randomized gaps; suppression honored |
| Cron stops firing or errors silently, so nothing sends | M9 job heartbeats, a stale-heartbeat banner, and an alert through a channel independent of the failing component |
| Reply/bounce tracking quietly stops, so sequences keep running | M9 poll heartbeat and cursor-lag checks, invariant findings for active enrollments, and a weekly end-to-end canary |
| A sequence stalls (no next step, stuck `sending`, stuck `after_send_pending`) | M9 queue-state checks on the Health page plus safe, audit-logged recovery actions |
| A bad deploy or data change breaks the app irrecoverably | M9 confirms backup retention and rehearses a restore; schema changes remain migration-only |
