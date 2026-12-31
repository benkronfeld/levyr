# Reference Docs

> **Purpose:** Highlight feature-specific documentation for complex logic that would otherwise be buried in a large spec — for example auth, payments, or sending flows.
>
> **Scope:** An index only. It points to deep-dive documents for flows that are hard to reconstruct from code or a spec section alone. It does not restate the spec, duplicate `architecture.md`, or track milestones.
>
> **Maintenance:** When a complex flow is implemented or changed, add or update its document and its row here. When a row's target changes, fix the link in the same change.

## What belongs here

Create a reference doc when a flow:

- spans more than one component (UI + route handler + database + external API),
- has failure/recovery behavior that is not obvious from the happy path,
- carries security or compliance requirements, or
- has already caused confusion once.

Do **not** create one for straightforward CRUD. Link the spec section instead.

## Layout

Detailed docs live in `docs/reference/<topic>.md`, relative to this folder (`Core Documentation/docs/reference/`). This file is the index; keep it current.

## Feature docs

| Topic | Document | Status | Current source of detail |
|---|---|---|---|
| Auth and identity (single-owner login, proxy, RLS, `is_owner()`) | [`docs/reference/auth.md`](docs/reference/auth.md) | Written (M1) | `proxy.ts`, `lib/auth/**`, `lib/supabase/{server,cookie-options}.ts`, `app/(auth)/login/**`, `app/(app)/layout.tsx`; spec §2.1, §2.5; migrations `20261114052317_initial_schema.sql`, `20261115120000_m1_auth_hardening.sql` |
| Gmail OAuth, token encryption, mailbox lifecycle, history cursor, classifier, and the M0 spike | [`docs/reference/gmail-oauth.md`](docs/reference/gmail-oauth.md) | Written (M0) | `lib/gmail/**`, `lib/crypto/**`, `lib/spike/**`, `app/api/mailboxes/**`, `app/api/spike/**`, migration `20261115054837_m0_spike.sql`; spec §1.6 M0, §2.2, §2.5 |
| Outgoing mail formatted like Gmail web: rules, sources, remaining differences | [`docs/reference/gmail-format.md`](docs/reference/gmail-format.md) | Written (not verified against a real message) | `lib/email/**`, `lib/gmail/mime.ts`, `lib/engine/send.ts`, `lib/inbox/reply-service.ts` |
| Public demo site: isolation, fictional fixtures, no storage or sending | [`docs/reference/demo-site.md`](docs/reference/demo-site.md) | Written (as built; not deployed) | `DEMO_MODE` deployment, browser store, deny-by-default proxy, per-visitor AI credit, deploy steps |
| Reliability: heartbeats, Health page, error log, invariant checks, alerts, recovery, backups | [`docs/reference/reliability.md`](docs/reference/reliability.md) | Runbook (built locally; not deployed or verified) | Thresholds, failure modes, recovery refusals, backup and restore, acceptance checks |
| Sending engine: claim RPC, tick, retries, reconciliation, poll application, pixel | [`docs/reference/sending-engine.md`](docs/reference/sending-engine.md) | Written (M4; live verification deferred to M5) | `supabase/migrations/20261115190000_m4_sending_engine.sql`, `app/api/cron/tick/route.ts`, `lib/engine/**`, `lib/poll/**`, `lib/spike/check-mailbox.ts`, `app/api/t/o/**`; spec §2.2–§2.3 |
| Sending engine: claiming, gaps, daily caps, retries, crash reconciliation | `docs/reference/sending-engine.md` | To write | Spec §2.2–§2.3; `architecture.md` Sending engine |
| Reply/bounce polling and enrollment state transitions | `docs/reference/polling.md` | To write | Spec §2.2 |
| Inbox and Engagement: reply listing, live thread view, in-thread manual replies, engagement aggregation | [`docs/reference/inbox-engagement.md`](docs/reference/inbox-engagement.md) | Written (M6) | `lib/inbox/**`, `lib/supabase/{inbox,engagement}.ts`, `lib/engagement/**`, `lib/gmail/{client,body}.ts`, `app/api/{inbox,engagement}/**`, `components/{inbox,engagement}/**`; spec §1.5 Inbox/Engagement, §1.6 M6, §2.4 |
| Open tracking, pixel tokens, proxy detection | `docs/reference/open-tracking.md` | To write | Spec §2.2; checklist §E |
| Lead enrichment (Add lead), company add enrichment, email cache, and LinkedIn import | [`docs/reference/finder.md`](docs/reference/finder.md) | Written (M7; updated 2026-12-12) | `lib/leads/{auto-create,add-service}.ts`, `lib/companies/add-service.ts`, `lib/finder/**`, `lib/import/**`, `lib/providers/**`, `lib/ai/deepseek.ts`, `lib/supabase/found-emails.ts`, `app/api/leads/route.ts`, `app/api/companies/route.ts`, `components/leads/add-lead-dialog.tsx`, `components/companies/add-company-dialog.tsx`; spec §1.5 Leads/Companies/Lead enrichment, §1.6 M7, §2.4, §2.6 |
| MCP server, OAuth and the Claude and ChatGPT connectors (M18) | [`docs/reference/mcp.md`](docs/reference/mcp.md) | Written (built locally; not deployed) | `lib/mcp/`, `app/api/{mcp,oauth}/`, `lib/supabase/mcp.ts` |
| People/Companies profile cards and cached contact bios | [`docs/reference/contact-profiles.md`](docs/reference/contact-profiles.md) | Written (M7 follow-up) | `components/common/contact-profile-dialog.tsx`, `lib/bio/**`, `app/api/{leads,companies}/[id]/bio`, `lib/supabase/{leads,companies}.ts`, migration `20261123140000_contact_bios.sql`; spec §1.5 Leads, §2.4, §2.6 |
| AI personalization and the humanize pass | `docs/reference/ai-personalization.md` | To write (later version; not in MVP) | Spec §1.7 and §2.6 |
| One Location format for generated values | [`docs/reference/location-format.md`](docs/reference/location-format.md) | Written (M23; built, not deployed) | `lib/location/**`, `scripts/normalize-locations.mjs`; spec §1.5 Location format |
| Payments and billing | — | Not applicable | Billing is an explicit MVP non-goal (spec §1.3) |

## When a doc is added

1. Write it in `docs/reference/<topic>.md` (under `Core Documentation/`) with a purpose/scope header like the core docs.
2. Add a row to the table above with the real path and status.
3. Cross-link it from `architecture.md` where the flow is summarized.
4. Record the addition in `changelog.md`.
