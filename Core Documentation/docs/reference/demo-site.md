# Public demo site (planned — final MVP step)

> **Purpose:** Define the shareable demo of the finished app for friends and recruiters: what it must do, what it must never touch, and the recommended way to build it without exposing the real product.
>
> **Scope:** Requirements and architecture plan only. The demo is built **after** M0–M9 and MVP acceptance. Nothing here changes the production app, schema, or deployment.
>
> **Status:** Planned; not implemented. Source of truth for the requirement is spec §1.6 (final step); milestones live in `project_status.md`.

## Hard constraints

1. **Separate deployment.** The demo has its own Vercel project and hostname. It is never the production deployment and never shares production environment variables.
2. **No production data.** It never connects to the production Supabase project and contains no real leads, companies, templates, mailboxes, or email content. All fixtures are fictional.
3. **No production secrets.** The demo project has no `SUPABASE_SERVICE_ROLE_KEY`, Gmail/OAuth secrets, `TOKEN_ENCRYPTION_KEY`, `CRON_SECRET`, Hunter/Tavily/DeepSeek keys, or mailbox tokens. The build and runtime fail closed if a production secret is present.
4. **No sending.** Gmail send, mailboxes, `/api/cron/tick`, `/api/cron/poll`, the open pixel, and opt-out routes are disabled or absent. Sending-related UI is hidden or clearly marked “disabled in the demo.”
5. **No storage of visitor input.** Nothing a visitor enters is written to a server database, a shared store, or logs. Demo state is per-browser and resets on reload or an explicit **Reset demo** control.
6. **No interference.** Taking the demo down, breaking it, or wiping it cannot affect the production app or database. The reverse is also true.
7. **Fictional data only.** Names, emails, companies, and sequences are made up; no production record may be copied into fixtures.
8. **Shareable and decommissionable.** The link works without an owner login, is `noindex`, shows a short “Demo — nothing is saved or sent” banner, and can be removed by deleting the demo deployment.

## Recommended architecture

- **Build flag:** a `DEMO_MODE` environment variable set only on the demo Vercel project. Production never has it.
- **Access:** a demo-only auth branch (or a separate `(demo)` route group) bypasses the owner login. The real auth code remains the only path when `DEMO_MODE` is off.
- **Data seam:** keep the repository boundary (`lib/supabase/**` callers) behind a small data interface so a demo adapter can serve fixtures. Server components read fixtures; client mutations update a per-tab browser store (memory + `sessionStorage`) and re-render. A reset restores the seeded fixtures. No server write path exists in demo mode.
- **Stubs:** Finder, AI personalization, and template preview return pre-written fixture results. No Hunter, Tavily, or DeepSeek calls.
- **Disabled routes:** mailbox, send, cron, pixel, and opt-out handlers return a demo read-only response (or are not registered) under `DEMO_MODE`.
- **Deployment:** one extra Vercel project built from the same repository with only demo-safe env values. A dedicated project (rather than a path on production) keeps the URL, env, and blast radius separate.

## Options considered

| Option | Verdict |
|---|---|
| Per-visitor browser session store on fixture data | **Recommended** — full UI exploration, no server persistence, no database to maintain. Requires the data seam. |
| Read-only fixture pages with mutations disabled | Acceptable fallback if the seam is too costly; interactions like add/edit would not persist even for the session. |
| A separate ephemeral Supabase demo project with a nightly reset | **Rejected under the no-storage constraint.** It is isolated, but it stores visitor input and adds a database to operate. Reconsider only if Ben relaxes the constraint. |
| Demo path inside the production deployment | **Rejected** — shares env, secrets, and blast radius with production. |

## Work breakdown (when the demo is built)

1. Introduce the data seam and a demo adapter; seed fictional folders, lists, leads, companies, tags, templates, and sequences.
2. Add the `DEMO_MODE` guards: auth bypass, disabled sending/mailbox/cron/pixel/opt-out routes, and a startup assertion that production secrets are absent.
3. Add the demo banner, reset control, and per-tab store for mutations.
4. Create the separate Vercel project/domain with demo-only env; set `noindex`.
5. Run the isolation checklist below before sharing the link.

## Isolation checklist

- [ ] Production Supabase host, Gmail, and AI vendor hosts are absent from the demo’s network traffic.
- [ ] The demo project has none of the production secrets; the startup assertion passes.
- [ ] No send, mailbox, cron, pixel, or opt-out route performs work in demo mode.
- [ ] Creating/editing/deleting in the demo changes only the current browser tab’s store; reload and Reset restore fixtures.
- [ ] No visitor input appears in server logs, cookies, or any database.
- [ ] The link is `noindex`, requires no owner login, and shows the demo banner.
- [ ] The production app, database, and mailboxes are unchanged after using and deleting the demo.

## Open decisions (resolve at build time)

- Whether editing should persist for the tab session (recommended) or the demo should be strictly read-only.
- Whether the demo includes the Sequences/Finder/Engagement screens as fixtures or only Leads, Companies, and Templates.
- The demo hostname (`demo.` subdomain or a Vercel URL) and whether the link is permanent or taken down after sharing.
