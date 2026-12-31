# Public demo site (M13)

> **Purpose:** How the shareable demo works, what it must never touch, and how to run it.
>
> **Status:** Built, not deployed or production-verified. The demo store SQL has never been run, so credit and demo chat are untested. Requirements: spec §1.5, Public demo (it wins over anything here).

## Rules

- A second Vercel project built from this repository with `DEMO_MODE=1`. Production never sets it.
- No production database, data, or secrets. No Gmail, sending, cron, pixel, opt-out.
- Companies are real (Ben, 2026-12-25). People, emails, replies and profiles are made up, and addresses use `example.com`. No fictional founders or executives at real companies, and nothing claims a role is open.
- Every company a person names has a record. The sample people's are the listed sample companies; a company a visitor names (add lead, CSV import, editing or autofilling a person's company) gets an unlisted record with a placeholder website (`*.example.com`), location, size and bio, shown in its popup but not in Companies or the chatbox. Adding that company later reuses the record. Nothing is searched for, and cards show initials.
- The data is framed as a student looking for a startup role (Ben, 2026-12-25): the persona is Alex (no last name; Ben, 2026-12-27), a Lehigh University sophomore studying computer science who is looking for startup internships. Nothing about fundraising or investors. The demo has no notice box or reset button (Ben, 2026-12-25). Keep new fixtures in that frame.
- Edits stay in the visitor's browser. The only server-side records are hashed visitor ids and spend counters.

## How it works

| Part | Behaviour |
|---|---|
| Pages | Each page under `app/(app)/` returns a demo component (`components/demo/`) before the owner check, rendering the same workspace components as production. |
| Data | `lib/demo/fixtures/` seeds an in-memory store (`lib/demo/store.ts`), with dates relative to today. **Reloading the page resets the demo** (Ben, 2026-12-25): never persist demo data in browser storage. Saved Dashboard chats are hand-written in `fixtures/chats.ts` and must agree with the other fixtures; new questions are kept in the same store until a reload. |
| `/api/*` | A `window.fetch` shim (`lib/demo/router.ts`, `lib/demo/handlers/`) answers from the store. An unknown path returns `demo_unavailable`. Only chat and credit reach the server. |
| Sending and lookups | Launch, pause, resume, and Inbox replies are simulated. Find contact searches the web for real (see below); bios and Autofill return sample results. Mailbox connect and uploads are disabled. |
| Proxy | Deny by default: the listed app pages, `GET /api/demo/credit`, `GET /api/demo/health` (booleans only, for production's two-day checks), `POST /api/demo/chat`, and `POST /api/demo/find`. Server Actions and every other route are refused. `/`, `/login`, and `/demo` redirect to `/dashboard`. |
| Fail closed | `assertDemoEnv()` (`lib/demo/mode.ts`) runs at build and startup and throws if a production variable is set. |
| Indexing | Every response is `noindex`. |

A new page or API route is unreachable in the demo until it is added to the lists in `proxy.ts` (and `lib/demo/proxy.test.ts`). A new `fetch("/api/…")` in a component needs a demo handler.

## API credit and usage

- There are no invite links or sign-in: anyone can open `/demo`. Ben chose this over the invite links in spec §1.5.
- Each visitor gets $1, counted against a keyed hash of their IP address (`lib/demo/visitor.ts`; an IPv6 address counts by its /64). The address is not stored. People on one network share the $1, and someone who changes address gets another.
- `DEMO_GLOBAL_CAP_USD` (default 20) is the real spending limit across everyone. Once it is used up, chat stops for all visitors.
- The store is its own Supabase project, set up with `supabase-demo/schema.sql`. Keep that file out of `supabase/migrations/`, which pushes to production. Its `invites` table holds one row per visitor; setting `disabled` blocks that visitor.
- Every paid call a visitor causes (DeepSeek, Tavily, won.dev) is charged to their $1 at list price; Tavily's free monthly credits are not subtracted. `recordUsage()` collects a request's calls (`lib/usage/demo-meter.ts`, `lib/demo/spend.ts`).
- `demo_reserve()` holds credit before a request (chat $0.18624, Find contact $0.15, bio or company $0.08, summaries $0.02), and `demo_settle_usage()` replaces the hold with the real cost and adds to the per-provider counts, whether or not the request succeeded. A DeepSeek call that was given up on has no token count and is charged $0.02304. Credit smaller than a hold cannot be spent on that action.
- Settings > Usage shows the visitor's own figures from `GET /api/demo/credit`, starting at $0.00 of $1.00. They survive a reload. There are no sample figures.
- The account pop-up's bar (M19) shows the visitor's searches and won.dev lookups this UTC month against `DEMO_TAVILY_VISITOR_CREDITS`, from the `searches` field of the same route. No new SQL.
- The store needs `supabase-demo/schema.sql`, `search-credits.sql` and `usage.sql`, in that order. Without `usage.sql`, holds are never replaced and the Usage page is unavailable.
- If the store is unreachable, no model call is made.
- Demo chat requires `DEEPSEEK_MODEL=deepseek-flash`, runs the app's own chat tools (web research on the demo's search limits), and allows 6 steps of 1,200 output tokens. The server changes its copy of the snapshot and returns the changes, which the tab repeats (`lib/demo/handlers/chat-ops.ts`). Nothing sends, and as in the app nothing changes in a message that read a reply. The question and a snapshot of the visitor's data go to DeepSeek and are not stored. A new chat tool needs a demo store method (`lib/demo/chat-actions.ts`).
- History summaries for emails that are not samples come from `POST /api/demo/summary`, paid from the same credit and kept in the tab until a reload.

- The Dashboard has one model, **DeepSeek V4.1 Flash**, shown as a label with no menu; it answers in the chat on the capped demo engine. Claude and ChatGPT are not offered and there is no MCP endpoint (Ben, 2026-12-30).

## Find contact

- `POST /api/demo/find` runs real Tavily searches and a grounded DeepSeek read (`lib/demo/find-service.ts`). No email is made up, and a searched person's company gets no invented facts. The bio route (`lib/demo/finder.ts`) looks up a verified work email with `DEMO_WONDEV_API_KEY` (else `WONDEV_API_KEY`), counted as one search credit; without the key only an address stated on the web is used.
- Anyone with the link can search a real person; results stay in their tab.
- Each search takes one credit before it runs: `DEMO_TAVILY_VISITOR_CREDITS` (default 150) per visitor and `DEMO_TAVILY_GLOBAL_CREDITS` (default 750) for everyone, per calendar month. Its real cost also comes out of the visitor's $1.
- Needs `DEMO_TAVILY_API_KEY` (never `TAVILY_API_KEY`, which stops the demo from starting) and `supabase-demo/search-credits.sql` run once in the demo's store. Without either, a find fails and nothing is searched.

## Running locally

`npm run dev` serves the landing page, sign-in, and the real app on port 3000. `npm run dev:demo`, in a second terminal, serves the demo on port 3001 with production variables blanked and its own `.next-demo` build folder. In development the landing page's Demo links go there. Demo chat answers only if the demo store variables are set.

## Deploying

1. Create a Supabase project for the demo only and run `supabase-demo/schema.sql`, `search-credits.sql` and `usage.sql` in its SQL editor.
2. Create the Vercel project with **only** `DEMO_MODE=1`, `DEMO_SUPABASE_URL`, `DEMO_SUPABASE_SERVICE_ROLE_KEY`, `DEMO_COOKIE_SECRET` (32+ characters; it keys the IP hash, and changing it resets everyone's credit), `DEMO_GLOBAL_CAP_USD=20`, `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`, and `DEMO_TAVILY_API_KEY`.
3. Share `https://<demo-host>/demo`.
4. Set `NEXT_PUBLIC_DEMO_URL` on **production** to the demo host and redeploy it. The landing page then links to the demo, and `/demo` on production redirects there. It must not be the production host, which would redirect to itself.

## Checks before sharing a link

- [ ] No production Supabase, or Gmail host appears in the demo's network traffic.
- [ ] The demo project has no production variables.
- [ ] Edits affect only the current tab; they survive moving between pages, and a reload restores the fixtures.
- [ ] Server logs hold no visitor text.
- [ ] `/demo` opens without a login, and is `noindex`.
- [ ] Chat answers about a lead just added, refuses to send email, and stops when the global cap is set very low.
- [ ] Production is unchanged.

## Removing it

Delete the demo Vercel project and the demo Supabase project. Production is unaffected.

The sample companies are real, and their logos are stored inline in `lib/demo/fixtures/logos.ts` (rendered with the app's rules, shown on first paint, no request). A company a visitor names shows initials. Their sizes and locations are approximate sample values.
