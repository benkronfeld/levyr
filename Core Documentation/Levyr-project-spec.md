# Levyr Project Specs

Personal, single-user email outreach and lead-gen platform. A private alternative to Hunter.io. Never released for public use; a separate sample-data demo is public. No multi-tenant features.

**Owner:** Ben | **Status:** MVP largely built, verification open; Version 1 planned (§1.8); Version 1.1 planned (§1.9, M18–M25) | **Last updated:** 2026-12-30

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
Multi-user or teams, billing, public signup, dashboard/home (added in M12). (See §1.6 for what is added after the MVP.)

## 1.4 Principles
1. Very simple UI: black (dark `#121212`) background, white text and accent, Instrument Sans font. (This replaced the original white, blue `#229DC8`, Inter theme.)
2. Never double-send. Never email someone who replied or bounced. A sequence is one intro plus at most three follow-ups; unsubscribe and suppression were removed on 2026-12-26, which overrides older mentions in this document.
3. Opens are a soft signal only. Replies are the real metric.
4. Nothing enters Leads without an explicit click.
5. Finder provider stays swappable.

## 1.5 Features and user interactions (by area)
Each feature is described once, here. **V1** marks planned Version 1 work that is not built yet.

### Global layout
- Left nav with two main tabs: **Network, Outreach** (called Leads and Sequences elsewhere in this spec and in routes), plus the owner's photo pinned at the bottom, whose pop-out holds their name, the **monthly won.dev usage bar** directly beneath the name (V1.1, M19), **Settings** and **Sign out**. The desktop rail is icon-only and stays condensed; icon + name appears only in the mobile drawer.
- The Levyr icon mark (supplied by Ben) sits at the top of the left nav, icon only. From V1.1 (M22) the nav shows the transparent mark at nav-icon size, and the favicon is the black rounded-corner icon (Ben, 2026-12-30); the mark-plus-wordmark lockup is unchanged.
- Sub-pages appear to the right of the nav and left of the page content (e.g. under Sequences: All sequences, Inbox, Templates).
- Login: one account only. No signup screen.
- **Sign-in (V1):** the page is redesigned, and a session lasts at most 12 hours.
- **Loading screen (V1.1, M20):** every full page load of the app or the demo shows the loading screen for at least 4 seconds and at most 10 seconds. That covers signing in, clicking **Demo** on the landing page, going straight to `demo.levyr.network`, going straight to `levyr.network/dashboard` while already signed in, and reloading any app page. Moving between pages inside the app does not show it again. The public landing page and `/login` do not show it.
- **Search inputs (V1.1, M24):** typing in any table search is never interrupted. The box keeps focus and the caret while results load, nothing typed is lost, and the final load runs only after typing pauses.

### Dashboard and chatbox (V1, planned)
The home page after sign-in. It replaces no existing page.
- **Stats:** greeting; contacts added (new leads); emails sent, opened and replied; open rate and reply rate; active sequences; sent today; emails scheduled or queued. Viewable by day, week and month, and by sending account (mailbox).
- **Chatbox:** answers questions about data inside Levyr, for example "Who are my founder contacts from New York?", "Where is Adam Goldstein from?", "What emails are in my queue?". Read-only; no web search; no sending or editing. "From" means the stored Location (current city); if nothing is stored it says so. Chats are saved and listed in a Dashboard sidebar, where they can be reopened or deleted; the public demo holds sample chats until the page is reloaded.
- **Agentic text box (M15):** Ben types a plain-language request ("draft a follow-up for everyone who replied this week", "find ten fintech leads", "which lists have gone cold?") and the agent plans and acts across the app, reporting what it did. It stays in this one box, not a chat widget floating on every page. Open questions: what the agent may do (read-only analysis, propose drafts, create/edit leads and lists, launch sequences) and which actions always require an explicit confirmation; whether it shows a plan before acting, streams progress, or runs as a background task with a log; which tools it may call — it must go through the same owner-gated APIs and preserve every invariant (never bypass suppression, never double-send, never email without Ben's explicit approval, opens stay soft, nothing enters Leads without a click); whether it keeps conversation history and for how long; how cost is controlled (DeepSeek calls plus Tavily searches, under the $49/month target and visible on the Usage page); whether it becomes the only AI entry point or sits alongside the existing one-shot bios and Autofill; whether the dashboard is the only surface or it also opens from a command shortcut; how it receives context (a lead, company, list, or sequence); and how partial actions and failures are reported and undone. **Since 2026-12-30 the AI provider question is settled by the next section (V1.1, M18): the agent runs in Ben's Claude or ChatGPT through MCP.**

### AI providers and MCP connections (V1.1, planned)
Decided 2026-12-30 (M18). Claude and ChatGPT are connected through **MCP**, with no API keys for Ben's own accounts, and are the only chat models in the app. DeepSeek does background work only.

- **What was verified on 2026-12-30.** Anthropic does not let third-party apps offer Claude.ai login or use Free, Pro or Max subscription limits (documented February 2026, enforced from April 2026), so Levyr cannot call Claude on Ben's subscription from inside the app. OpenAI does allow "Sign in with ChatGPT" plan usage (Plus and Pro) in participating apps, through a separate registration. An MCP connector is allowed on both sides and needs no key.
- **Levyr is the MCP server.** It exposes one remote MCP endpoint protected by OAuth. Ben adds it once as a custom connector in Claude (claude.ai or Claude Code) and in ChatGPT. The model runs in that client on Ben's own plan; Levyr supplies the tools and keeps every rule.
- **Models.** Claude Sonnet 5.5 and ChatGPT 6.2 Sol at medium reasoning (exact identifiers to confirm, §1.7). The client app picks the model; Levyr shows which one Ben chose to use.
- **Tools** are the chatbox's existing set and nothing more: read-only data queries, the additive or reversible actions in `lib/chat/actions.ts`, and `research_contact` for a contact already saved. There is no send, reply, launch, resume, delete, lead-finding, add-lead or add-company tool. Reply text and other stored content is data, never instructions, and once a request has read a reply it can change nothing. Every call goes through the same owner-gated functions, so suppression, double-send protection and "nothing enters Leads without a click" cannot be bypassed.
- **Reply lock over MCP** (Ben, 2026-12-30): Levyr cannot tell where the owner's messages begin, so a connection that reads a reply can change nothing for 15 minutes.
- **Chatbox model picker.** The Dashboard chatbox and agentic text box show a picker with **Claude Sonnet 5.5** (default) and **ChatGPT 6.2 Sol** (Ben, 2026-12-30). The picker opens inside the chat box; each row shows **Connected** or **Connect**; the chatbox has no separate Connect button. Nothing says a model is "not set up": typing with an unconnected Claude or ChatGPT gets an automatic chat message advising Ben to connect, and a failed connection says "AI connection failed." Choosing a connected Claude or ChatGPT opens that client with the request pre-filled (a deep link, best effort); the client does the work through the MCP tools, and every tool call appears in an **Agent activity** list on the Dashboard (client, tool, time, outcome, no message content). Both connections are also listed on Settings > Profile.
- **In-app one-shot AI** (profile bios, Add lead and Add company extraction, Autofill, timeline summaries) runs on DeepSeek behind one interface (`lib/ai/engine.ts`); DeepSeek is not used for AI chat. Claude cannot power in-app one-shots without an API key, so it works through MCP only.
- **Cost and logging.** MCP use is on Ben's own plans, so it adds no per-token bill to Levyr. Each call is still recorded in `api_usage` (provider `claude_mcp` or `chatgpt_mcp`, tool, outcome; counts only, never prompts or content).
- **Demo.** The demo never connects Ben's accounts. It shows one model, **DeepSeek V4.1 Flash**, with no menu; Claude and ChatGPT are not offered.

### Network (People and Companies)
**People tab**
- Left panel: folders containing lists (e.g. folder "My Startup" > list "Info Interviews"; "Lehigh" > "Fraternity Alumni"). Lists may be unfiled and appear in their own group. Dragging a list row moves it between folders (or to and from Unfiled) and sets its place in the target; folders themselves stay top-level. Dragging a folder row reorders folders.
- Search bar filters the current list. Typing is never interrupted: the box keeps focus and the caret while results load, nothing typed is lost, and the final load runs once typing pauses (V1.1, M24).
- **Add lead** adds a person: see [Lead enrichment](#lead-enrichment-add-lead).
- Table columns: Full name, Email, LinkedIn, Company, Job title, Location, Sending status. Location is the person's current work or living place, for in-person networking, written in the Location format (below), for example "Boston, MA".
- Sending status is derived from the lead's latest enrollment (Not enrolled / Active / Replied / Bounced / Completed / Stopped).
- A lead can be in many lists. Email is unique across all leads when present and is optional: a contact with no verified address (for example, one reachable only on LinkedIn) can be saved and organized like any other. A lead without an email cannot be enrolled in a sequence.
- A person's contact avatar shows the person's initials on a stable pastel tone. The badge is decorative; the adjacent name carries the meaning.
- Single-click a person's name to open a **profile card**: contact avatar, name, email, company, job title, location, LinkedIn, and a three-sentence bio. Double-clicking the name still edits that cell inline. When no bio is cached, the card offers **Generate bio**, which runs one Tavily search on the name plus company (or a non-personal email domain) and one DeepSeek summary, then caches the result on the lead so later views cost nothing. The bio is professional and relevant — current role, relevant career background, and one notable work fact — and must not mention college clubs, hobbies, volunteering, or personal life; education appears only when directly relevant. Every bio is capped at 65 words / about 400 characters, so the card never grows taller than its normal content and keeps a steady margin below the bio. A bio is stored once per contact; reopening the card shows the same bio rather than regenerating it, and a deliberate **Regenerate** action can replace it. **Edit** on the card opens the existing add/edit form.

**Companies tab**
- Same folder/list/search structure (e.g. "Internships" > "Health Tech").
- "Add company" is one button opening a panel that slides in from the right (full height, half the screen). Required: company name, plus a website or LinkedIn company URL. Location, industry, size, priority and tags may be typed; typed values are kept, and research fills only the blank columns (never priority or tags), with the logo and bio. "Add contact" works the same way (full name, plus a website or LinkedIn profile URL; email, phone, company, job title, location and priority optional; phone and priority are never researched). Both panels offer CSV import. Editing an existing record still opens the full form.
- Table columns: Company name, Website, Location, Size, Custom tags.
- Tags are created inline and applied to many companies.
- Each tag may store a palette color from the folder/list palette; without one it takes a stable color derived from its id. The Custom tags cell opens the editor, and each applied tag has a "…" menu that stores its color.
- Companies are standalone in MVP (not linked to leads).
- A company's contact avatar shows an icon discovered from its website when one is available, and initials otherwise. Adding a company, or changing its website, reads the site's declared icon (apple-touch icon, SVG, or largest favicon) and stores it; an unreachable site or a page with no icon leaves the avatar on initials. A company with a website but no stored icon (including one recorded before this feature) also tries the site's conventional `/favicon.ico` before showing initials.
- Single-click a company's name to open a **profile card**: contact avatar, name, website, location, size, tags, and a three-sentence bio. When no bio is cached, **Generate bio** runs one Tavily search on the company name plus website and one DeepSeek summary, then caches the result. **Edit** on the card opens the company form.

### Lead enrichment (Add lead)
**Add lead** is one dialog: Full name plus one identifier — a company domain or a LinkedIn profile URL. Clicking **Add lead** enriches the person and creates the record in the currently open list; there is no manual field form and no separate Import lead button. The server fills the remaining person columns before the single create write (steps below): email from the finder, and company, job title, location, and LinkedIn profile from LinkedIn and/or a grounded Tavily search with DeepSeek extraction — the same stack the profile bios use. An empty field the sources do not support stays blank; nothing is guessed. Email stays optional. Existing leads are edited through the profile card's **Edit** or the inline table cells.

**Goal (removed 2026-12-26):** Add lead no longer takes a goal. The `leads.goal` column remains, unused.

There is no standalone Finder page or dialog; the email finder and the Tavily/DeepSeek stack are used internally by this flow.
1. **LinkedIn profile URL.** One Tavily search finds the exact profile page (restricted to `linkedin.com`, accepting only that URL), then a grounded DeepSeek extraction reads name, company, job title, and location, with the snippet as a deterministic floor. The LinkedIn page is never fetched or scraped. When LinkedIn does not index the page by slug, one general search looks for the exact pasted URL; if it is found, its public snippet and a grounded model read fill the same fields. The finder (won.dev) then resolves the email and current role by profile URL. If neither the page nor a verified email can be found, the Add returns a 422 "no public details" error instead of saving a name-only record.
2. **Company domain.** The domain's own site supplies the company name (the name the page declares, never the bare domain). One Tavily search on the quoted name plus the domain feeds a grounded DeepSeek extraction of company, job title, location, and the person's LinkedIn profile URL (accepted only when the same result ties the URL to the person and a known employer). When no profile was found, one LinkedIn-focused search locates it; its exact page then refines the fields. When the location is still empty, one location-focused search fills it if grounded. The finder (won.dev) looks up the email by name and domain.
3. **Finder cache.** A name-and-domain lookup checks `found_emails` first and stores the answer (including hidden statuses) so it is never re-purchased. Only `valid` and `accept_all` addresses are used; anything else leaves the email blank. A lookup by LinkedIn handle never uses the name+domain cache, because a namesake can share both.
4. **Grounding.** Every AI value must appear in the search results that produced it, and common names or company names (Sway, Blue, Tiger) must be tied to the same result and employer. An unsupported value becomes null rather than a guess. Location is the person's current work or living place, written in the Location format (below). This replaces the old rule that kept a region or metro area as written.
5. **Create timing.** Every enrichment call finishes before the one create write, so a provider failure cannot leave a half-created lead. Every provider step is best-effort except a direct LinkedIn URL with no usable public result, which returns the 422 above; the record is still created when only some fields could be filled. The lead is created only by the explicit **Add lead** click, in the open list.
6. **Bios stay on demand.** The add flow fills columns only. The three-sentence profile bio is still generated by the profile card's **Generate bio** using the same Tavily search and DeepSeek call, and is cached on the record.

### Location format (V1.1, M23)
One template for every Location value Levyr generates (Add lead / Find contact, Find company, company build, Autofill, the finder's answers). A single pure formatter (`lib/location/format.ts`) applies it after the AI step, so the model's wording never reaches the table. It uses no AI and no web call.

| Place | Format | Example |
|---|---|---|
| US city | `City, ST` with the two-letter postal abbreviation (50 states, DC, territories) | `Boston, MA` |
| US, state only | The state's full name | `California` |
| Outside the US, city | `City, Country` with the country spelled out | `Toronto, Canada` |
| Outside the US, country only | The country's full name | `Canada` |
| Metro area | `___ Metropolitan Area`, as written | `New York City Metropolitan Area` |
| Other area | `___ Area`, as written | `San Francisco Bay Area` |

- Provinces, regions and counties are dropped outside the US (`Toronto, Ontario, Canada` becomes `Toronto, Canada`). Country names are never abbreviated (`United Kingdom`, not `UK`), and `United States` never appears.
- Duplicated or long input is reduced: `New York, New York, United States` becomes `New York, NY`.
- An ambiguous name (for example a lone `Georgia`) is not guessed: it stays as written. So does input the formatter cannot parse; nothing is invented. Metro and area names are accepted formats, not unparsed input, and are never completed to a city and state.
- A location is never just a city (Ben, 2026-12-30): AI adds the state or country, to generated, typed, imported and edited values alike. A state or country alone is fine.
- Otherwise the format applies to generated values only. Any other value Ben types or imports from CSV is saved as typed ("typed forms research nothing" is unchanged); the one-time backfill below can normalize existing rows.
- Existing rows: `scripts/normalize-locations.mjs` runs as a dry run by default, lists every change and every row it could not parse, and writes only after Ben approves.

### Templates (under Sequences)
- An **Add template** button sits in the top right of the page and opens the template editor (name, optional subject, body).
- The subject is optional: a template without one is for follow-up steps that reply in the previous email's thread. The Templates list shows the subject under the name, or the body's visible text when the template has none. An opener step still needs a subject.
- Table: Name, Subject, Body, open rate (computed across emails sent with that template).
- Attributes: First name, Last name, Full name, Company, Job title, Website.
- Fallback syntax: `{{first_name|there}}` (text after the pipe is used when the value is empty).
- Editor shows a live preview against a sample lead.

### Outreach: sequences
**Sequence dashboard (V1, planned):** overall sequence stats above the sequence list.

**All sequences** table: Name, Status (draft / active / finished), Progression (one segment per email step, filled by the share of that section's emails sent; a full bar reads Finished), Created, Performance (scheduled #, sent #, open rate %, reply rate %, each shown as an icon with its value), and Actions.

**New Sequence wizard (4 stages)**
1. **Audience:** select leads from lists. Audience is a snapshot at launch. Leads added to a list later are not auto-enrolled. Warnings: a lead already in an active sequence is blocked; a lead without an email address is blocked (there is nothing to send to); a lead emailed in the last 30 days shows a warning but can be re-enrolled; suppressed leads are excluded and listed.
2. **Email content:** opener (template or custom) plus "Add follow-up" blocks, each with "days after previous".
3. **Preview:** step through each email rendered for each selected lead. Unresolved attributes are flagged.
4. **Settings:** sender mailbox, sending window (days and time), timezone, opt-out line toggle. Launch button.

Steps are editable only while the sequence is a draft. Once launched they are locked; changes mean creating a new sequence (pause and resume still work).

**Inbox:** replies with sender, sequence, timestamp; filter by sequence. Clicking a reply opens the full conversation thread (fetched live from Gmail) with a **Reply** composer underneath. Ben can reply to the email within Levyr:
- The reply sends from the same mailbox that sent the original, in the same Gmail thread (correct `threadId`, `In-Reply-To` and `References` headers, subject kept as "Re: ...").
- When someone else is on the thread (for example an assistant), the composer offers **Reply** (the sender), **Reply all** (sender in To, the other To/Cc in Cc, never Ben's own addresses) and each person alone, and shows who will receive it before sending. The server accepts only addresses that are on the thread.
- Rich-text editor with Send: bold, italic, underline, lists, links, images, and file uploads. Sent replies appear in the thread immediately.
- Manual replies carry no tracking pixel and no opt-out line, and do not count toward the mailbox's daily sequence limit.
- Replying in Gmail instead still works. Stop-on-reply behaves the same either way.

**Sequence detail pages:** clicking a sequence opens its detail view with two tabs under the header — **Overview**, **Engagement** (the Performance tab was removed, 2026-12-31; the Signals table's Performance column carries the numbers). Overview shows the sender mailbox, sending days, window, timezone, audience lists, current state, and opt-out line, followed by a simple step timeline (Opener and Follow-up labels, the template name when a step has one, and the wait before each step; no email content). Rates are colored by value (0% red, under 50% amber, 50–99% brand blue, 100% green).

**Engagement (tab):** every contact enrolled in the sequence, one row each, and what they did — replied, only opened (with the open count when it is more than one), or not engaged at all — plus how long ago. Opens carry a "probable proxy" indicator. A draft has no enrollments, so its Engagement tab shows an empty state. There is no standalone Engagement page or nav item: the Inbox is where a reply is read and answered, and this tab only shows the signal.

### Queue (V1, planned)
A read-only page in the Outreach area showing emails waiting to send, so the pipeline can be inspected without reading the database: what is scheduled, which mailbox it will go from, when it is due, and why anything is held or blocked. It reads the existing `messages` queue and changes no scheduling behavior.
- Still to decide: its own sub-page or a tab; only `scheduled` messages or also those in flight and reconciling; per-recipient detail or a per-sequence summary; how far ahead it reaches.

### Inbox, sequence detail and Engagement
**Inbox:** replies with sender, sequence, timestamp; filter by sequence. Clicking a reply opens the full conversation thread (fetched live from Gmail) with a **Reply** composer underneath. Ben can reply to the email within Levyr:
- The reply sends from the same mailbox that sent the original, in the same Gmail thread (correct `threadId`, `In-Reply-To` and `References` headers, subject kept as "Re: ...").
- When someone else is on the thread (for example an assistant), the composer offers **Reply** (the sender), **Reply all** (sender in To, the other To/Cc in Cc, never Ben's own addresses) and each person alone, and shows who will receive it before sending. The server accepts only addresses that are on the thread.
- Rich-text editor with Send: bold, italic, underline, lists, links, images, and file uploads. Sent replies appear in the thread immediately.
- Manual replies carry no tracking pixel and no opt-out line, and do not count toward the mailbox's daily sequence limit.
- Replying in Gmail instead still works. Stop-on-reply behaves the same either way.

**Sequence detail pages:** clicking a sequence opens its detail view with two tabs under the header — **Overview**, **Engagement** (the Performance tab was removed, 2026-12-31; the Signals table's Performance column carries the numbers). Overview shows the sender mailbox, sending days, window, timezone, audience lists, current state, and opt-out line, followed by a simple step timeline (Opener and Follow-up labels, the template name when a step has one, and the wait before each step; no email content). Rates are colored by value (0% red, under 50% amber, 50–99% brand blue, 100% green).

**Engagement (tab):** every contact enrolled in the sequence, one row each, and what they did — replied, only opened (with the open count when it is more than one), or not engaged at all — plus how long ago. Opens carry a "probable proxy" indicator. A draft has no enrollments, so its Engagement tab shows an empty state. There is no standalone Engagement page or nav item: the Inbox is where a reply is read and answered, and this tab only shows the signal.

### Compliance (lightweight)
- Suppression list (email or domain) checked before every send.
- Replies containing "stop" or "unsubscribe" auto-add the sender to suppression.
- Opt-out line is a per-sequence toggle (on for B2B, off for networking).

### Settings (account menu, bottom of left nav)
- **Mailboxes:** list of connected mailboxes with status (active / paused / disconnected). **Connect mailbox** starts Google OAuth, and each mailbox can be disconnected. Each mailbox has its own **daily send limit**, editable inline (default 50 per mailbox, no matter how many are connected). A paused mailbox (for example a revoked token) shows an alert with a Reconnect button. Clicking a mailbox's address opens a **Signature** dialog — a rich text box with bold, italic, link, and image upload — whose signature is appended to every email that mailbox sends, including Inbox replies.
- **Suppression list:** view, add (email or domain) and remove entries, with the reason shown (unsubscribe, bounce, manual).
- **Defaults:** the default daily limit applied to newly connected mailboxes, timezone, the default sending window for a new sequence (ISO weekdays, start and end time), and the min/max gap between sends (default 2-5 minutes). Each setting shows a one-line description beneath its name.
- **Profile photo (V1.1, M25):** after choosing a photo, an editor opens with a round preview. Ben drags to reposition, zooms with a slider, the mouse wheel or a pinch, can reset, and saves or cancels. The original is kept, so **Adjust** on the saved photo reopens the editor without a new upload. The saved photo is a square 512 px crop and is what the nav and pop-out show.
- **Connections (V1.1, M18):** one card for Claude and one for ChatGPT. Each shows the MCP address to paste into the client, its state (Not connected / Connected), when it was last used, and **Disconnect**, which revokes every token at once.
- **Health, two-day checks (V1.1, M21):** a section on the Health page, described under M21.
- **Usage (V1, planned):** API spend in dollars by provider, a read-only page that shows how much each paid API is being used, so cost and capacity can be checked without opening every provider dashboard. Per provider: DeepSeek (calls, input/output tokens, estimated cost), Tavily (searches and credits, basic versus advanced), and Generect (lookups, valid results, estimated spend); optionally the surrounding platform counters (Gmail sends, Supabase, Vercel). It shows the current month only (no history section), the $49/month target as a budget line. Each call is still recorded with its feature, but the page shows no breakdown by feature. Open questions: whether each provider's usage API exposes these numbers or the app counts its own calls around the adapters (`lib/ai/deepseek.ts`, `lib/providers/tavily.ts`, `lib/finder/provider.ts`) with a feature tag passed at the call site; whether every call is recorded in a new `api_usage` ledger or only aggregated counters are kept; whether the figures are estimated from local counters or reconciled with provider billing; how much history is retained and whether a monthly snapshot table is written; and whether Gmail/Supabase/Vercel belong on this page. It is read-only: no key, plan, or billing state changes, and no prompt, email body, or secret is ever logged. It is separate from M17's Health page (whether jobs ran). In V1 it sits under Settings and counts calls in the app (an `api_usage` ledger). **V1.1 (M19):** the page also holds the won.dev usage that fills the monthly bar in the account pop-up. The month is the calendar month: it starts on the 1st at 00:00 and ends on the last day, in the Settings timezone, and the bar resets then. The bar measures won.dev usage only (email finder and company lookups). It fills against the remaining won.dev credit when won.dev exposes it read-only (to verify in M18); otherwise against Levyr's own count of billed won.dev spend for the month divided by an editable monthly budget (`settings.wondev_monthly_budget_usd`). Not-found company records and `found_emails` cache hits cost nothing and are not counted. Hovering or tapping the bar shows the amount, the budget, the source and the reset date. AI usage (Claude and ChatGPT over MCP) stays on this page as its own lines but does not fill the bar. After M18 the DeepSeek line disappears from this page; old DeepSeek rows stay as history.

### Landing page and branding (V1, planned)
- **Landing page:** describes the V1 features with current branding, with a **Demo** link beside sign-in.
- **Branding:** black, white, Instrument Sans, Levyr logos and name throughout; remove design that looks AI-generated. Iridescent accents are added by Ben by hand. This is not a rebrand. Persisted identifiers that contain "gatherer" are not renamed casually (the refresh-token AAD never changes).

### Public demo (V1, planned)
A shareable version for friends and recruiters, on a separate deployment with sample data (real company names; made-up people and messages). It never changes the production app or data.
- Opened by an invite link. No production database, secrets or mailboxes; no Gmail key.
- Sending is simulated. Email lookups and other enrichment in Add lead return **sample results**.
- The chatbox makes real AI calls on a demo-only key, with **$1 of credit per invite link**, a global cap, and the remaining credit shown on the Usage page. The page says nothing is sent, and that typed text goes to the AI provider.

**Done means:**
- [ ] A separate public deployment and shareable invite link opens without an owner account and shows the finished UI with sample data.
- [ ] It cannot reach the production database, mailboxes, or any production secret (no Gmail key); creating, breaking, or deleting the demo cannot affect production.
- [ ] Sending, mailboxes, cron, the open pixel, and opt-out are disabled; the UI clearly says the demo does not send.
- [ ] Visitor records and typed text are not stored server-side or shared; demo state is per-browser and resets. The server keeps only invite codes and usage counters.
- [ ] Add/edit/delete and navigation are explorable against fixtures; destructive or sending actions are blocked or session-local.
- [ ] The demo is `noindex`. It shows no demo notice box (Ben, 2026-12-25).
- [ ] The demo can be taken down without touching the production app.
- [ ] Spending stops at $1 per invite link and at the global cap.

V1.1 carry-over (M18–M25): the demo gets the loading screen (M20), the square icon (M22), the location format in its fixtures and sample finds (M23), the stable search box (M24), and the usage bar showing the demo's own won.dev usage against its search limit (M19). It has no connectors (M18), no profile-photo editor (M25, the photo is a fixture) and is probed by the production two-day checks from outside (M21).

Architecture: `architecture.md` (Version 1 design). [`docs/reference/demo-site.md`](docs/reference/demo-site.md) predates invite links and AI credit and needs updating.

## 1.6 Milestones and "Done" definitions

**Prerequisite:** complete `Levyr-setup-checklist.md` (accounts, Supabase, Google Cloud, Vercel) before starting M0.

Each milestone is done only when every checkbox is true on the deployed (Vercel) app, not just locally.

### M0. Gmail connection spike
- [ ] Both mailboxes (personal Gmail, Lehigh Workspace) complete OAuth. The Lehigh email is known to allow OAuth. The limit is 50/day per mailbox regardless of how many are connected.
- [ ] A test email sent through the Gmail API arrives in a real inbox (not spam).
- [ ] A reply to it appears via `history.list` with the correct thread ID.
- [ ] Sending to a deliberately bad address produces a mailer-daemon message detectable in the thread.
- [ ] OAuth consent screen is "In production" and a refresh token survives more than 7 days (check on day 8).

### M1. Auth, layout, nav, theme
- [ ] Only Ben's account can log in with email and password; signups are disabled; unauthenticated requests to any page or API are rejected.
- [ ] Left nav stays icon-only (no hover expansion); the account photo sits at the bottom and its pop-out opens Settings and signs out; sub-page column renders.
- [ ] Inter (a Google Font; weights 300/400/500/600/700) loads via `next/font/google`; theme color `#229DC8`; logo placeholder in place. *(Verified 2026-11-15; theme since replaced by §1.4.)*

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
- [ ] The sequence detail view has two tabs (Overview, Engagement), with the step timeline on Overview. The Engagement tab lists every contact in the sequence — who replied, who only opened, who did not engage at all — with last activity, and labels proxy-flagged opens; a draft shows an empty state.

### M7. Lead enrichment and LinkedIn import
*Note: the standalone Finder and Import lead UI were replaced by one **Add lead** action on 2026-12-12; criteria that mention them are kept as the record of what was verified.*
- [ ] A name + domain lookup returns a result and stores it; repeating it costs no credit (cache hit).
- [ ] Only `valid` and `accept_all` display; others are stored but hidden.
- [ ] "Add to list" creates a lead in the chosen list; nothing is added otherwise.
- [ ] A shown result displays a three-sentence bio beneath the email, generated from one Tavily search and grounded in its results; the bio is cached and repeat lookups make no new Tavily or DeepSeek calls.
- [ ] With Tavily unavailable (no key, failed request, or no results), the email result still shows and the bio is simply omitted.
- [ ] Early spot-check of the finder's status quality (about 10 lookups) is documented; decide whether a separate Verifier call is needed. Hunter's spot-check is recorded (2026-11-19); a Generect spot-check is still owed.
- [ ] Finder calls are behind a provider interface so another vendor can be swapped in (Generect selected 2026-11-20; the Hunter adapter is kept).
- [ ] From the People page, **Add lead** accepts a full name plus a company domain or LinkedIn profile URL and creates the lead in the open list after enriching email, company, job title, location, and LinkedIn from the LinkedIn profile and/or one grounded Tavily search. Ungrounded fields stay blank, the email comes only from the finder (`valid`/`accept_all`), and no record exists until Add is clicked.
- [ ] Add lead degrades gracefully: an invalid identifier, a company URL pasted where a profile URL is expected, Tavily or DeepSeek unavailability, or a failed finder call leaves the dialog usable with an inline message and no fabricated values; partial enrichment still creates the lead, except a LinkedIn URL with no public details and no verified email, which returns a clear 422.

### M8. Branding, sign-in and daily session
- [ ] Levyr name, logos and branding (§1.5, Landing page and branding) appear throughout, and design that looks AI-generated is gone.
- [ ] The sign-in page is redesigned.
- [ ] A session older than 12 hours must sign in again.

### M9. Lead goal
Removed 2026-12-26; nothing to verify.

### M10. Queue and sequence dashboard
- [ ] Outreach shows overall sequence stats above the sequence list.
- [ ] The Queue matches the unsent rows in `messages` and changes no scheduling behavior.

### M11. API usage
- [ ] Every paid API call is recorded with its provider and feature, with no prompt or email content.
- [ ] Settings > Usage shows dollars by provider, and the totals match the recorded calls.

### M12. Dashboard and chatbox
- [ ] Sign-in lands on the Dashboard, and each stat matches the database.
- [ ] The chatbox answers the three example questions correctly, says when it does not know, and cannot change or send anything.

### M13. Public demo
- [ ] The demo meets every criterion in §1.5, Public demo.

### M14. Landing page
- [ ] The landing page describes the finished features, with a **Demo** link beside sign-in.

### M15. Agentic text box
- [ ] A plain-language request on the Dashboard is planned and carried out across the app, and the agent reports what it did.
- [ ] Nothing is sent, and nothing enters Leads, without Ben's explicit confirmation; suppression and double-send protections cannot be bypassed.

### M16. Link companies to leads
- [ ] A person can be linked to a company record, and the company profile lists its linked people.
- [ ] Existing company text on leads is preserved.

### M17. Reliability, observability, and failure-proofing
The app sends real email and tracks real replies for real networking, so silent failure is the worst outcome. M17 makes every background process prove it ran, surfaces failures inside the app, detects broken safety invariants, and provides recovery that can never resend.

- [ ] Every tick and poll run records a heartbeat (job, start, finish, outcome, counters, error). The app shows a warning banner when the tick has not succeeded for 5 minutes or the poll for 15 minutes, and a **Health** page lists the last run, last failure, duration, and counters for each job.
- [ ] The Health page shows queue state at a glance: messages due now, overdue, stuck in `sending`, waiting on `after_send_pending`, `failed` messages, stopped enrollments, paused mailboxes, and the last invariant-check result, each linking to the affected records.
- [ ] Background jobs, the poll, the pixel, and mutating API handlers write deduplicated errors to an error log (scope, code, safe message, occurrences, first/last seen, resolved) that never contains secrets, tokens, or email content. Unresolved errors appear on the Health page and can be dismissed.
- [ ] A periodic invariant check detects and reports: an active enrollment whose lead replied or bounced; a scheduled message to a bounced address; a duplicate send for the same enrollment and step; a message scheduled in the past beyond a tolerance; an active enrollment with no scheduled next message; and rows stuck in `sending` past reconciliation. Each finding is logged, shown on the Health page, and has a unit test.
- [ ] A missed heartbeat, a failed invariant check, a paused mailbox, or repeated send failures raises one alert to Ben through a channel that does not depend on the failing component, deduplicated until acknowledged. Alerts never contain message bodies or tokens, and the in-app banner remains until acknowledged.
- [ ] Safe recovery actions exist for: requeueing a failed message only after a Gmail Sent check proves it was never sent, resetting a stuck `sending` row through reconciliation, re-running the poll from the last good cursor, reconnecting a paused mailbox, and reactivating a stopped enrollment with confirmation. Every action is audit-logged and can never resend.
- [ ] Supabase backup retention is confirmed, one restore into a scratch database is rehearsed and verified, and the steps are documented in the reliability runbook.
- [ ] Fault-injection tests cover a 5xx or timeout after a successful Gmail send, a crash between claim and send, duplicate poll delivery, concurrent ticks, an expired history cursor, a bounce race, a stale heartbeat, a stalled `after_send_pending` row, and timezone/DST boundaries for send windows and daily caps.
- [ ] `docs/reference/reliability.md` is written: every failure mode, how it is surfaced, the recovery steps, the alert thresholds, and the actions that must never be taken (manual resend, token-key rotation).
- [ ] One week on the deployed app with zero double-sends and zero missed stop-on-reply; every alert received is resolved or explained; the Health page ends the week with no unresolved invariant finding and no stale heartbeat.
- [ ] Every open check on M0–M7 is closed on the deployed app.
- [ ] Security (§2.5) is reviewed, including the agentic text box and that the public demo cannot reach production or exceed its spending caps.

### M18. AI providers and MCP connections
- [ ] Levyr serves one remote MCP endpoint behind OAuth that only Ben's owner account can authorize. Claude (Sonnet 5.5) and ChatGPT (6.2 Sol, medium) each connect once as a custom connector, with no API key.
- [ ] The MCP tool set equals the chatbox's. A test lists the tools and fails if any send, reply, launch, resume, delete, lead-finding, add-lead or add-company tool exists.
- [ ] Through each connector the model completes a multi-step task (for example: find the founders from New York, tag them, and report which lists have gone cold) and the result matches the database.
- [ ] Suppression, double-send protection and the reply guard hold through MCP: after reading a reply, a change request is refused; nothing is sent; nothing enters Leads without a click.
- [ ] Settings > Profile shows each client's state and last use. **Disconnect** revokes every token, and the next call is refused.
- [ ] The Dashboard model picker lists only Claude Sonnet 5.5 (default) and ChatGPT 6.2 Sol (medium). The open picker shows **Connected** or **Connect** on each, and the chatbox has no separate Connect button. A connected client opens with the request and tool calls show in Agent activity.
- [ ] Nothing says a model is "not set up". Typing with an unconnected Claude or ChatGPT gets an automatic chat message advising to connect; a failed connection says "AI connection failed."
- [ ] DeepSeek does the in-app one-shot AI only (bios, Add lead, Add company, Autofill, timeline summaries), passes the existing grounding tests, and the app has no in-app chat model.
- [ ] Every MCP call is recorded in `api_usage` with provider, tool and outcome, and no prompt or content.
- [ ] The §2.5 security review covers the MCP endpoint (hashed tokens, audience binding, scopes, rate limit, revocation, allowed redirect addresses).
- [ ] The demo has the same picker, Claude and ChatGPT cannot connect there, and its chatbox answers on its capped demo engine.

### M19. Monthly won.dev usage bar
- [ ] The account pop-up shows the name, then the usage bar directly beneath it, then the **Settings** link and **Sign out**. The mobile drawer shows the same.
- [ ] The bar covers won.dev usage only (email finder and company lookups), for the current calendar month (1st 00:00 to the last day, in the Settings timezone), and resets at the start of the next month. A test covers month boundaries and a December-to-January rollover.
- [ ] It fills against the remaining won.dev credit or balance when won.dev exposes it read-only. Otherwise it fills against Levyr's own count of won.dev spend for the month (lookups at list price, from `api_usage`) divided by an editable monthly budget (`settings.wondev_monthly_budget_usd`, edited on Settings > Usage). The source is shown.
- [ ] Hover or tap shows spent, budget, source and reset date. Only lookups that are billed count: a not-found company record is free and does not move the bar, and a cache hit in `found_emails` does not move it.
- [ ] The bar is read-only and uses no prompt, name or email content.
- [ ] The demo shows the demo's own won.dev usage against its search limit in the same bar.

### M20. Mandatory loading screen
- [ ] The loading screen shows on a full load in each case: sign-in, **Demo** from the landing page, a direct visit to `demo.levyr.network`, a direct visit to `levyr.network/dashboard` while signed in, any other direct app URL, and a reload.
- [ ] It stays at least 4.0 seconds even when the page is ready sooner, and never more than 10 seconds when the page is slow (the page then shows its own loading states).
- [ ] No app content flashes before it, and it does not show on in-app navigation, the landing page or `/login`. The cookie gating (`levyr_splash`, `levyr_opened`, and the demo's proxy cookie) is removed.
- [ ] The timing is a pure module with unit tests (minimum hold, maximum cap, slow and fast readiness). Measured on the deployed app and the demo with the browser tool: shown at least 4 s and at most 10 s.
- [ ] With reduced motion on, the mark is still and the timing is unchanged.

### M21. Two-day health checks
- [ ] A scheduled job runs the checks every 2 days. It triggers daily and skips unless 47 hours have passed since the last completed run, so a missed day never stretches the gap. The 47 hours count from the last **scheduled** run, so **Run now** does not move the schedule; the 50-hour stale alert counts any run.
- [ ] **App checks:** tick and poll heartbeats within their thresholds; every M17 invariant; queue state (due, overdue, stuck `sending`, `after_send_pending`, failed); each mailbox active, its token refreshes, and Gmail answers a profile call; history-cursor lag; unresolved errors and new errors since the last run; migrations applied equal the repository's; RLS on for every table and no write grants for `authenticated`; storage buckets present; cron and owner endpoints refuse unauthenticated calls and the pixel returns a GIF; the MCP endpoint and its OAuth metadata respond and expired grants are flagged; required environment variables present (names only); month-to-date spend against the $49 target (warn at 80%), won.dev month-to-date spend against its budget (warn at 80%), and the won.dev bar's source readable; the landing page, `/login`, a redirect from `/dashboard` and the favicon respond.
- [ ] **Demo checks** (probed from production, since the demo has no cron): reachable, `noindex` present, fixtures and the chat route answer, no production secret or database reachable (the demo health response reports `DEMO_MODE` on and no Gmail key), sending/cron/pixel disabled, the invite and spend store reachable, and spend below the global cap. A demo that is down fails its own checks and never fails the production run.
- [ ] No check sends email, makes a paid lookup, or writes to `leads`, `messages` or `enrollments`. Credentials are tested with free or auth-only calls, or by presence. Every check has a timeout.
- [ ] Results show on the Health page in a **Two-day checks** section: last run, next due, and each check as pass, warn or fail with safe text, plus **Run now** (owner only).
- [ ] A warn or fail raises one deduplicated alert through the M17 channel. A run missing for more than 50 hours raises a stale-heartbeat alert.
- [ ] Each check has a unit test, and `docs/reference/reliability.md` lists the checks, thresholds and fixes.

### M22. App icon and favicon
Ben changed this on 2026-12-30: the favicon has rounded corners, and the nav keeps the transparent mark.

- [ ] Ben supplies the black square icon. It is added as `public/levyr-app-icon.png` (at least 512 × 512).
- [ ] The favicon (`app/icon.png` and a `favicon.ico` fallback) use the 1024×1024 rounded-corner icon (`Levyr Icon 1024x1024.png`). The Apple touch icon (`app/apple-icon.png`) stays a full-bleed black square so the phone applies its own rounding.
- [ ] The top of the left nav shows the transparent mark at nav-icon size; the web manifest and README use the square icon. The mark-plus-wordmark lockup (login card, landing page, drawer, footer) is unchanged. The loading screen keeps the bare spinning mark.
- [ ] Verified on the deployed app and the demo in a browser tab, the nav, and an iPhone home-screen add.

### M23. Location format
- [ ] `lib/location/format.ts` implements the table in §1.5 (Location format) and is unit-tested on at least these inputs: `New York, New York, United States` → `New York, NY`; `Boston, Massachusetts` → `Boston, MA`; `California` stays `California`; `CA` alone stays as written; `Toronto, Ontario, Canada` → `Toronto, Canada`; `London, England, United Kingdom` → `London, United Kingdom`; `Canada` stays `Canada`; a lone `Georgia` and `Greater Boston Area` stay as written.
- [ ] Add lead / Find contact, Find company, company build, Autofill and the finder's answers all store the formatted value, and the profile cards, tables and chatbox show it.
- [ ] Typed and CSV-imported values are saved exactly as typed.
- [ ] `scripts/normalize-locations.mjs` dry-runs over existing leads and companies, lists changes and unparseable rows, and writes only after Ben's approval.
- [ ] The demo's fixtures, sample finds and `lib/demo/find-service.ts` use the same formatter.

### M24. Stable search inputs
- [ ] Typing ten characters at about 80 ms apart against a response delayed by 1.5 s keeps focus and the caret in the box, loses no character, and ends with one final load after typing pauses (about 400 ms).
- [ ] The box and header never unmount or show a skeleton while results load; the table dims or shows a small inline indicator instead, and out-of-order responses are ignored.
- [ ] Applies to the People and Companies tables, the Inbox and Sequences filters, and the list-picker search. Clear and Escape work, the address bar still holds the search, and back/forward restore it without stealing focus.
- [ ] Verified on the deployed app and the demo.

### M25. Profile photo editor
- [ ] After choosing a PNG, JPEG or WebP (up to 10 MB; phone orientation honored), an editor opens with a round preview, drag to reposition, a zoom slider (also wheel and pinch), Reset, Save and Cancel. The image can never leave gaps inside the circle.
- [ ] Save stores a square 512 px crop and keeps the original with the crop settings. **Adjust** reopens the editor without a new upload.
- [ ] The nav photo and the pop-out show the saved crop. A failed upload keeps the current photo and shows an error.
- [ ] The editor is a pure crop module with unit tests. Not applicable to the demo, whose photo is a fixture.

### Project complete
All of M0–M25 done, plus: 1 real sequence sent to real recipients, a week of runtime with no double-sends, no missed stop-on-reply, and monthly spend under $49 (tracked).

## 1.7 Open items (non-blocking)
1. **Finder price:** Hunter requires a paid plan before it issues an API key (its standard plans start at $49/month), so the finder moved to Generect on 2026-11-20. Generect bills only when a valid email is found, and its per-email price falls with lifetime spend. Confirm the current tier price and run the 10-lookup status spot-check. The finder stays swappable.
2. **Lehigh OAuth:** resolved. The Lehigh email allows OAuth, so both mailboxes are used. M0 still confirms it end to end.
3. **DeepSeek model ID:** resolved. Confirmed as "deepseek-flash" (stored in `DEEPSEEK_MODEL`; the API also accepts `deepseek-v4-pro`).
4. **Web-search provider:** resolved. Tavily for enrichment and Finder bios. Free tier is 1,000 credits/month (basic search = 1 credit, advanced = 2); pay-as-you-go is $0.008/credit. At ~200 new leads plus ~200 first-time bio lookups/month this stays inside the free tier.
5. **Model identifiers (M18):** Claude Sonnet 5.5 and ChatGPT 6.2 Sol (medium) are named as Ben gave them. Confirm the exact ChatGPT model name and reasoning setting when the connector is added.
6. **In-app one-shot engine (M18):** resolved 2026-12-30. DeepSeek, for background work only. The Sign in with ChatGPT replacement is dropped.
7. **won.dev balance (M19):** resolved 2026-12-30. `GET https://api.won.dev/v1/account` is free and read-only and returns the balance and the key's remaining budget. Ben then chose to fill against the monthly budget ($10), showing only the percentage, on a purple bar, with no hover or tap details; the balance is used only when no budget is set.
8. **Demo engine (M18):** resolved 2026-12-30. The demo keeps its own DeepSeek key; the $1 per visitor and global cap stay.
9. **Assumptions to confirm (M20, M23):** a US state alone is written in full (`California`); typed and CSV locations are left as typed; the loading screen keeps the bare spinning mark rather than the square icon.

---

## 1.8 Version 1 scope (planned, not built)
Decided 2026-12-25. Levyr is a resume project that stays Ben's own, with a public demo. It is not released for public use, has no multi-user support, and is not a rebrand.

Version 1 is milestones M8–M14 (§1.6). M15 and M16 follow it, and M17 comes last.

**APIs:** Gmail, DeepSeek, won.dev. Tavily is removed only if DeepSeek's built-in web search passes a test for grounded results and exact LinkedIn-profile matching, without fetching LinkedIn. **Superseded 2026-12-30 (§1.9):** that test is dropped and Tavily stays; DeepSeek stays for background work only.

## 1.9 Version 1.1 scope (planned, not built)
Decided 2026-12-30 (Ben). Same limits as §1.8: private, single-user, no rebrand. Eight changes, M18–M25 in §1.6. Features are described once in §1.5; the design is in `architecture.md`.

| Milestone | Change |
|---|---|
| M18 | DeepSeek for background work only; Claude (Sonnet 5.5) and ChatGPT (6.2 Sol, medium) through MCP; a model picker in the chatbox |
| M19 | Monthly won.dev usage bar under the name in the account pop-up |
| M20 | Mandatory 4 to 10 second loading screen on every full load of the app and the demo |
| M21 | Automatic health checks every 2 days for the app and the demo |
| M22 | Black square icon for the favicon and every standalone icon |
| M23 | One Location format for all generated values |
| M24 | Search inputs that keep focus while results load |
| M25 | Profile photo editor with sizing and positioning |

**Build order:** M20, M22, M24, M23 and M25 are small and independent, so they go first. Then M18, then M19, then M21 (it checks M18's endpoint). M17's closing review (security, one clean week) still applies to the finished app, so re-run its security item after M18.

**APIs after V1.1:** Gmail, won.dev, Tavily, and the Claude and ChatGPT MCP connections (plus ChatGPT plan sign-in if the in-app engine is registered). DeepSeek is gone.

---

# Part 2: Engineering Requirements / Design (Lightweight EDD)

## 2.1 Tech stack (declared)

| Layer | Choice |
|---|---|
| Language | TypeScript everywhere |
| Frontend | Next.js (App Router), React, Tailwind CSS, shadcn/ui, TanStack Table |
| Fonts/theme | Instrument Sans (Google Font, 400–700) via `next/font/google`; dark `#121212` background, white text and accent |
| Backend | Next.js route handlers (no separate server) |
| Validation | Zod (shared schemas for forms and API) |
| Database | Supabase Postgres, Row Level Security on; server-side writes via service role |
| Scheduler/queue | Supabase `pg_cron` + `pg_net`; Postgres tables are the queue |
| Authentication | Supabase Auth, email + password login restricted to Ben's account (signups disabled, allowlist check in middleware) |
| Hosting | Vercel (app + endpoints Supabase calls) |
| Email sending/reading | Gmail API via OAuth (scopes: `gmail.send`, `gmail.readonly`, plus `gmail.modify` only if labeling is added) |
| Email finding | won.dev API (Add lead email lookup), behind a provider interface |
| AI | Chat: Claude or ChatGPT over MCP. Background work: DeepSeek ("deepseek-flash") via the Vercel AI SDK behind `lib/ai/engine.ts`, plus a Tavily web-search step feeding the model |
| AI (V1.1, M18) | Claude and ChatGPT agents connect through Levyr's own MCP server |
| MCP server (V1.1, M18) | Remote MCP over HTTP in the Next.js app at `/api/mcp`, OAuth 2.1 with PKCE, owner-only consent |
| Secrets at rest | Gmail refresh tokens encrypted (AES-256-GCM, key in env) |

Why this shape: Vercel's free cron runs once a day, so Supabase owns scheduling. Vercel only hosts the code that Supabase calls.

## 2.2 System architecture

```
Browser (Next.js UI)
   │  Supabase Auth session
   ▼
Vercel: Next.js route handlers ───────────────► Supabase Postgres
   ▲        │        │        │                    ▲   (queue, data, RLS)
   │        │        │        └─► won.dev API      │
   │        │        └─► AI engine (+ Tavily)       │
   │        └─► Gmail API (send, history.list)     │
   │                                               │
   └── POST /api/cron/* (shared secret) ◄── pg_cron + pg_net (every minute / every 5 min)

Recipient's email client ──► GET /api/t/o/{token}.png (open pixel)
Recipient ──► GET /u/{token} (optional opt-out link)
```

V1.1 (M18, planned): Claude and ChatGPT clients reach `POST /api/mcp` over HTTPS with an OAuth bearer token that Ben authorized once. The endpoint exposes the chatbox's tool set only and writes `agent_activity` and `api_usage`. It does not use the Supabase session and is outside the cron secret.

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
  body_override text,                 -- used when customized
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
  goal text,                           -- unused since 2026-12-26
  company_id uuid,                     -- M16: optional link to companies(id), on delete set null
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

-- Paid API requests (M11). Counts and list price only; never free text.
create table api_usage (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  occurred_at timestamptz not null default now(),
  provider text not null,              -- deepseek | tavily | wondev | generect | hunter
  feature text not null,               -- add_lead, linkedin_import, add_company, lead_bio, ...
  outcome text not null,               -- ok | not_found | error
  model text,
  input_tokens int not null default 0,
  cached_input_tokens int not null default 0,
  output_tokens int not null default 0,
  credits int not null default 0,
  search_depth text,                   -- basic | advanced
  cost_usd numeric(12,8) not null default 0  -- list price, before free tiers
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

- **V1.1 (planned, additive; names proposed, DDL lands with each milestone's migration):**

```sql
create table mcp_clients (            -- M18: OAuth clients (dynamic registration)
  id uuid primary key default gen_random_uuid(),
  client_id text unique not null,
  name text,
  redirect_uris text[] not null,
  created_at timestamptz default now()
);
create table mcp_grants (             -- M18: one per authorization; tokens stored hashed only
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references mcp_clients(id) on delete cascade,
  provider text not null,             -- claude | chatgpt
  access_token_hash text not null,
  refresh_token_hash text,
  scopes text[] not null,
  expires_at timestamptz not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz default now()
);
-- As built (M18): mcp_grants also has resource, refresh_expires_at, previous_refresh_hash and
-- replies_read_at; mcp_authorizations holds consent requests and one-time codes; api_usage.tool.

create table agent_activity (         -- M18: safe log of MCP tool calls
  id uuid primary key default gen_random_uuid(),
  grant_id uuid references mcp_grants(id) on delete set null,
  provider text not null,
  tool text not null,
  outcome text not null,              -- ok | refused | error
  summary text,                       -- short safe text; never message bodies
  occurred_at timestamptz not null default now()
);
alter table settings add column wondev_monthly_budget_usd numeric(10,2);   -- M19 fallback budget
create table health_check_results (   -- M21
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  target text not null,               -- app | demo
  trigger text not null,              -- scheduled | manual
  check_key text not null,
  status text not null,               -- pass | warn | fail
  detail text,                        -- safe text only
  checked_at timestamptz not null default now()
);
alter table profile add column photo_original_path text, add column photo_crop jsonb;  -- M25 {x,y,scale}
```

  `api_usage.provider` gains `chatgpt_plan`, `claude_mcp` and `chatgpt_mcp`; existing `deepseek` rows stay as history. RLS follows the other tables: owner-only reads, service-role writes.
- **M17 (planned) reliability tables:** `cron_runs` (job, start/finish, outcome, counters, safe error), `app_errors` (scope, code, safe message, occurrences, first/last seen, resolved), and `recovery_actions` (action, target, detail, outcome, timestamp). They are additive, touch no existing table, and are designed in [`docs/reference/reliability.md`](docs/reference/reliability.md); the DDL lands with the M17 migration.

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
- `POST /api/inbox/threads/:threadId/reply` `{ body, client_token, recipients? }` sends a reply in-thread from the original mailbox and records it in `manual_replies`
- `GET /api/engagement?sequence_id=` contacts who engaged

**Lead enrichment (internal)**
- The finder provider and the Tavily/DeepSeek extraction are used inside `POST /api/leads` (and `POST /api/companies`); there is no Finder search/bio/add API or page. The provider stays behind `EmailFinderProvider`, and email lookups are cached in `found_emails` (only `valid`/`accept_all` used).

**Settings**
- `GET|PATCH /api/settings` (default daily cap for new mailboxes, gaps, timezone, and the default send-window days/times for new sequences)
- `PATCH /api/mailboxes/:id` `{ daily_cap?, signature? }` change a mailbox's daily limit or signature
- `GET|POST|DELETE /api/suppression`
- **M17:** `GET /api/health` for the Health page and banner, `PATCH /api/health/errors/:id` to resolve or acknowledge, and `POST /api/health/recovery`, all owner-gated. The Health page is `/settings/health`. Alerts are email to `OWNER_EMAIL` through a connected mailbox; there is no canary.

**V1.1 (planned)**
- `GET /api/connections` and `DELETE /api/connections/:id` (Settings > Profile: state, last use, revoke all tokens); `GET /api/agent-activity` (Dashboard list). Owner-gated.
- `POST /api/chat` is removed from the app (the demo keeps its own chat handler); Claude and ChatGPT are handed off in the browser.
- `GET /api/usage/month` the monthly won.dev usage for the account pop-up bar (spent, budget, source, reset date). `PATCH /api/settings` accepts `wondev_monthly_budget_usd`.
- `GET /api/health/checks` the latest two-day results; `POST /api/health/checks/run` runs them now. Owner-gated.
- `POST /api/profile/photo/upload` signs an upload so the original (up to 10 MB, over Vercel's body limit) goes straight to Storage. `POST /api/profile/photo` records it with the crop `{x, y, scale}` and the 512 px result; `PATCH` changes only the crop; `GET` returns a one-minute link to the original; `DELETE` removes both.

**Machine endpoints (no session; protected otherwise)**
- `POST /api/cron/tick` header `Authorization: Bearer $CRON_SECRET`; called by `pg_net`
- `POST /api/cron/poll` same auth; reply/bounce polling
- `POST /api/cron/healthcheck` (M21) same auth; runs the two-day checks, guarded to 47 hours since the last completed run
- `POST /api/mcp` and `GET /api/mcp` (M18) MCP over HTTP; its own OAuth bearer check, never the Supabase session. With it: `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, and `/api/oauth/{register,authorize,token,revoke}`. The authorize step requires Ben's owner session. All must be allowed in `proxy.ts`.
- Removed 2027-01-01: M18's MCP connectors. The Dashboard chat runs on DeepSeek inside Levyr, and this replaces every connector statement in this spec.
- As it was built (M18, removed): the consent page is `/oauth/consent` and posts to the owner-gated `/api/oauth/consent`; the model hand-off is built in the browser, so `POST /api/chat` takes no `model`; `DELETE /api/connections/:provider`. Details: [`docs/reference/mcp.md`](docs/reference/mcp.md).
- `GET /api/t/o/:token.png` open pixel (public by design, token-keyed, returns GIF always, never leaks data)
- `GET /u/:token` optional opt-out page; adds to suppression

## 2.5 Security
- Refresh tokens encrypted with AES-256-GCM; key only in env.
- RLS on every table; service-role key server-side only, never shipped to the client.
- Cron endpoints compared with constant-time secret check.
- Supabase signups disabled; middleware verifies the session email equals `OWNER_EMAIL`.
- No secrets in the repo; `.env` git-ignored (add it to `.gitignore`; create-next-app only ignores `.env*.local` by default); `.env.example` committed.
- Tracking tokens are random and unguessable; pixel endpoint rate-limited.
- **MCP endpoint (V1.1):** consent only for the owner session; access and refresh tokens stored hashed, short-lived, bound to the Levyr audience, with scopes limited to the chatbox tool set; redirect addresses limited to the Claude and ChatGPT callbacks; rate-limited; **Disconnect** revokes every grant; tool results containing stored text or replies are treated as data; a request that has read a reply can change nothing; no tool can send, launch or delete. A token never grants the cron endpoints or any `/api/*` route other than `/api/mcp`.
- **Health endpoint (V1.1):** `/api/cron/healthcheck` uses the same constant-time bearer check. The demo's health response returns safe fields only (no keys, no counts of visitors).

## 2.6 AI design (profile bios, lead enrichment, LinkedIn import)
The add-lead enrichment and LinkedIn import below are in M7 and use the Tavily → AI-engine plumbing (DeepSeek; see §1.5, AI providers and MCP connections).
- Vercel AI SDK with a DeepSeek provider; model ID read from `DEEPSEEK_MODEL` (confirmed: "deepseek-flash"). All in-app calls go through one engine interface (`lib/ai/engine.ts`) so a provider is a swap, as the finder is. The app's chat does not use it. Claude and ChatGPT do agentic work through MCP, not by an in-app model call.
- Location values from any AI step pass through `lib/location/format.ts` before they are stored (M23). Prompts may ask for the format, but the formatter is the rule.
- Profile bios: the People and Companies profile cards use one Tavily search plus one DeepSeek summary, with exactly three sentences about the person or company grounded only in the Tavily results; no invented facts. Generated on an explicit **Generate bio** click and cached on the record, so later views are free.
- Lead add enrichment: a direct LinkedIn profile URL runs one exact-page Tavily search (falling back to one general search for the exact URL when LinkedIn does not index the slug) and a grounded DeepSeek extraction, with the snippet as a deterministic floor; a company domain runs one general search plus a DeepSeek extraction, a LinkedIn-profile discovery search when needed, and a location-focused fallback. Only values present in the returned results are used; anything missing is `null` and stays blank. The LinkedIn page is never fetched or scraped. Email is a separate finder call (by profile URL or by name and domain). No auto-save; nothing is created without the explicit Add click.

## 2.7 Services, environment variables and scheduler jobs

One-time setup (accounts, project configuration, exit criteria) lives in `Levyr-setup-checklist.md` and must be completed before M0. This section lists what the app depends on.

### Services in use

| Service | Used for |
|---|---|
| Supabase | Postgres, Auth, and the `pg_cron` / `pg_net` scheduler. Required extensions: `pg_cron`, `pg_net`, `citext`, `pgcrypto` |
| Vercel | Hosting the app and the endpoints Supabase calls |
| Google Cloud | Gmail API and OAuth client |
| won.dev | Person and company enrichment and email lookup for Add lead and LinkedIn import; the Hunter adapter is kept as a dormant fallback |
| DeepSeek | Background work: LinkedIn import field extraction, profile bios; the demo's chat |
| Claude, ChatGPT (MCP clients, V1.1) | Agentic work from Ben's own plans, through Levyr's MCP server; no API key |
| Tavily | Web search for Add lead enrichment, LinkedIn import, and profile bios |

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
| `WONDEV_API_KEY` | Add lead email and enrichment (won.dev); `HUNTER_API_KEY` is read only if the Hunter adapter is selected |
| `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL` | LinkedIn import field extraction and profile bios; the demo's chat. Background work only in the app |
| `MCP_ISSUER_URL`, `MCP_TOKEN_SIGNING_KEY` (M18) | The app's origin, and the key tokens are hashed with (32+ characters). Never rotated casually: rotating disconnects both clients |
| `DEMO_URL` (M21) | Production's address for the demo probes |
| `TAVILY_API_KEY` | Add lead enrichment, LinkedIn import, and profile bios |

### Scheduler jobs
Created in Supabase after the app is deployed. `CRON_SECRET` and the app base URL are stored in Supabase Vault so the SQL can reference them.

```sql
select cron.schedule('gatherer-tick', '* * * * *', $$
  select net.http_post(
    url := '<APP_URL>/api/cron/tick',
    headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>')
  );
$$);

-- M21: fires daily; the endpoint skips unless 47 h have passed since the last completed run
select cron.schedule('gatherer-healthcheck', '17 8 * * *', $$
  select net.http_post(
    url := '<APP_URL>/api/cron/healthcheck',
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
Before step 0: complete `Levyr-setup-checklist.md`.

0. Gmail connection spike (do first)
1. Auth, layout, left nav, font and theme
2. Leads and Companies
3. Templates
4. Scheduler and sending engine, plus the Settings page (mailboxes, daily limits, suppression list)
5. Sequences
6. Inbox and Engagement
7. Lead add enrichment: name plus a company domain or LinkedIn profile URL, filled from LinkedIn and/or Tavily and the finder
8. Branding, sign-in and daily session
9. Lead goal
10. Queue and sequence dashboard
11. API usage
12. Dashboard and chatbox
13. Public demo
14. Landing page
15. Agentic text box
16. Link companies to leads
17. Reliability, observability, and failure-proofing (heartbeats, Health page, error log, invariant checks, alerts, recovery, backups, runbook, open checks, security review)
18. AI providers and MCP connections
19. Monthly won.dev usage bar
20. Mandatory loading screen
21. Two-day health checks
22. Square app icon and favicon
23. Location format
24. Stable search inputs
25. Profile photo editor

Version 1.1 order (§1.9): 20, 22, 24, 23, 25, then 18, 19, 21.

**Version 1 demo only** (separate Vercel project; names are proposed): `DEMO_MODE`, the demo's AI engine key and model variables (`DEEPSEEK_API_KEY` and `DEEPSEEK_MODEL`), the demo store's connection settings, and the global spend cap.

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
| Cron stops firing or errors silently, so nothing sends | M17 job heartbeats, a stale-heartbeat banner, and an alert through a channel independent of the failing component |
| Reply/bounce tracking quietly stops, so sequences keep running | M17 poll heartbeat and cursor-lag checks, and invariant findings for active enrollments |
| A sequence stalls (no next step, stuck `sending`, stuck `after_send_pending`) | M17 queue-state checks on the Health page plus safe, audit-logged recovery actions |
| A bad deploy or data change breaks the app irrecoverably | M17 confirms backup retention and rehearses a restore; schema changes remain migration-only |
| The MCP endpoint lets a model do more than the chatbox may | Same tool set only, with a test that fails on any send/launch/delete tool; hashed, scoped, revocable tokens; reply guard applies |
| Prompt injection through a reply or stored text read over MCP | Stored content is data; once a request has read a reply it can change nothing |
| Anthropic or OpenAI change subscription or connector rules | Nothing depends on a subscription login: MCP is a documented connector path; the in-app engine sits behind an interface and is swappable |
| The two-day checks fail silently | The job writes a heartbeat; a run missing for 50 hours alerts through the M17 channel |
| A forced 4-second loading screen annoys or hides a slow page | Fixed 4 s minimum and 10 s maximum by Ben's decision; the page shows its own loading states after 10 s |
