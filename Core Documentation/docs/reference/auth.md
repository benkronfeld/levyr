# Auth and Identity

> **Purpose:** Explain single-owner authentication as introduced in M1 — the login and sign-out flow, the proxy entry point, the owner allowlist, and the failure modes that are easy to miss when reading the code.
>
> **Scope:** Supabase Auth (email + password), `proxy.ts`, the server Supabase client and shared cookie options, `lib/auth/`, the login route, the authenticated layout, and the `app_owner`/`is_owner()` database authority. Product requirements live in `Levyr-project-spec.md` §2.1 and §2.5; milestone state lives in `project_status.md`. The temporary M0 spike gate is summarized only where it intersects this flow.
>
> **Maintenance:** Update this document whenever the proxy contract, the owner allowlist, the login/sign-out flow, or the session client changes. It describes the implemented M1 contract; production verification is tracked in `project_status.md`.

## Code map

| Concern | Files |
|---|---|
| Request entry point and route protection | `proxy.ts` |
| Per-request server Supabase client | `lib/supabase/server.ts` |
| Shared auth cookie options | `lib/supabase/cookie-options.ts` |
| Owner allowlist (pure) | `lib/auth/owner.ts` |
| Safe `next` redirect (pure) | `lib/auth/redirect.ts` |
| Login form schema (Zod) | `lib/auth/schema.ts` |
| Sign-in/sign-out server actions | `lib/auth/actions.ts` |
| Server-side owner lookup | `lib/auth/current-user.ts` |
| Login page and form | `app/(auth)/login/page.tsx`, `app/(auth)/login/login-form.tsx` |
| Authenticated layout | `app/(app)/layout.tsx` |
| App shell (nav, sub-nav) | `components/app-shell/**` |
| Env access | `lib/env.ts` (`ownerEmail()`, `supabaseAnonKey()`) |
| Owner row and RLS helper | `supabase/migrations/20261114052317_initial_schema.sql` (`app_owner`, `is_owner()`) |

## Login sequence

1. `GET /login` renders a single centered email + password form. There is no signup screen and no account-switching affordance. An already-authenticated owner is redirected to `/leads`.
2. The form submits to the `signIn` server action. Input is validated by the shared Zod `loginSchema` (email + bounded password), the same shape used by route handlers.
3. The action calls `supabase.auth.signInWithPassword` through the server client.
4. A failed credential check returns a single generic invalid-credentials message; the page does not reveal whether the address exists.
5. If authentication succeeds but the session email does not match `OWNER_EMAIL`, the action signs the user out and returns the same generic error. A valid Supabase account that is not the owner is therefore rejected at the application layer.
6. On success the action redirects to a validated `next` path, or to `/leads` when `next` is absent or unsafe.

Password sign-in needs no `/auth/callback` route: the session is written by the server client during the action. A callback route is added only if email links or password recovery are introduced later.

### Sign-out

`signOut` is a server action. It clears the Supabase session (and its cookies) and redirects to `/login`. The Settings page's sign-out form submits this action; it does not remove the session client-side. The button shows the owner's Google photo, or the initial of their email until one is saved. Login is still email and password: the photo is stored in `user_metadata` (`google_avatar_url`, `google_avatar_email`) when the owner's own address is connected as a mailbox (`lib/auth/google-avatar.ts`).

## Proxy contract

Next.js 16 renamed Middleware to **Proxy**. `proxy.ts` at the repository root exports a named `proxy(request, event)` function and a `config.matcher`; `middleware.ts` is deprecated and must not coexist with it. The proxy runs on the Node.js runtime; it does not export `runtime`.

The proxy creates a per-request Supabase server client bound to the request/response cookies, reads the session identity with `getClaims()`/`getUser()`, and compares the email to `OWNER_EMAIL`.

| Path | Treatment |
|---|---|
| `/login` | Public |
| `/api/cron/*` | Public — authenticated by `Authorization: Bearer $CRON_SECRET` |
| `/api/mailboxes/callback` | Public — authenticated by the OAuth state cookie |
| Future `/api/t/o/*`, `/u/*` | Public — recipient-facing pixel and opt-out |
| Static assets (`_next/static`, `_next/image`, `favicon.ico`, `robots.txt`, `sitemap.xml`, images/fonts) | Public |
| Other pages (`/leads`, `/sequences`, `/settings`, `/spike`) | Protected → redirect to `/login?next=<path>` |
| Other APIs (`/api/mailboxes`, `/api/spike/*`, including `/api/spike/unlock`) | Protected → `401 { "error": "unauthorized" }` with `cache-control: no-store` |

Two rules are load-bearing:

- **APIs are never redirected.** A protected API request returns a JSON 401; a 302 would be followed by a client and hide the failure.
- **The proxy is optimistic only.** It is a fast redirect/401 filter, not the authorization boundary. `app/(app)/layout.tsx` calls `requireOwner()`, and every mutating route handler and Server Action re-checks the owner itself. Writes use the service-role key, so RLS does not protect mutations; an optimistic proxy alone is not enough.

Page redirects for non-GET requests use status 303 so a Server Action POST is not replayed against `/login`; protected page and API responses are `no-store`. The matcher excludes Next build output (`_next/static`, `_next/image`), `favicon.ico`, `robots.txt`, `sitemap.xml`, images, fonts, CSS, and JS files; the public paths above are exempted in code as well.

`lib/env.ts` is safe to import from `proxy.ts` (Next aliases `server-only` for the proxy layer). `lib/spike/guard.ts` is not: it reads `next/headers`, which the proxy must not do. The proxy uses request/response cookies directly.

## Owner allowlist and the authoritative check

The allowlist is a single value, `OWNER_EMAIL`, set in the environment. `isOwnerEmail(sessionEmail, ownerEmail)` compares after trimming and lower-casing both sides. A missing, empty, or malformed owner value fails closed: no session is accepted, and the configuration error is logged. Signups stay disabled in Supabase Auth; the application check is a second gate, not the only one.

Two layers must agree:

- **Application layer:** `lib/auth/current-user.ts` exposes `getOwner()` and `requireOwner()`, memoized per request with React `cache()`. They use `auth.getUser()`, which the Auth server validates, and never `getSession()`, which trusts the cookie contents. `requireOwner()` redirects to `/login` for pages. Mutating handlers call the same check.
- **Database layer:** the single `auth.users` row is copied into private `app_owner`, and every RLS policy calls `is_owner()`. `app_owner` has RLS enabled and no client policy; `is_owner()` is a `security definer` function granted only to `authenticated`.

`app_owner` is seeded by the initial migration only when exactly one `auth.users` row exists. If the owner user was created after the migration, or more than one user exists, the row must be added manually. This is a pre-M1 data check, not runtime logic.

Because server writes use the service role, RLS and `is_owner()` do **not** stop a compromised or mis-scoped route handler. Every mutation must call `requireOwner()`/`getOwner()` before writing.

## 12-hour session limit (M8)

A session ends 12 hours after the password sign-in; refreshing tokens does not extend it. `isSessionExpired()` in `lib/auth/session.ts` takes the earliest `amr[].timestamp` from the access token and treats a missing or unreadable value as expired. It only decodes, so both callers validate the session with `getUser()` first:

- `proxy.ts` treats an expired session as signed out (401 or redirect) and signs it out locally to clear the cookies. It skips that sign-out on a non-GET `/login` request, where the removals would override the new cookies set by the sign-in action.
- `getOwner()` returns `null`, which covers layouts, Server Actions, and `apiOwnerGate()`.

An open tab learns of the expiry from the unread-count poll and shows a **Session ended** banner. The limit is enforced by the app only: Postgres RLS does not check session age, so a stolen refresh token could still read through the Data API. Supabase's own session time-box is a paid feature and is not used.

## Session and cookie failure modes

| Situation | Behavior |
|---|---|
| Wrong password | Generic invalid-credentials message; no account enumeration |
| Valid Supabase user, not `OWNER_EMAIL` | Signed out and rejected with the same generic error |
| Expired or missing session on a page | Proxy redirects to `/login?next=<path>`; `requireOwner()` redirects as a fallback |
| Expired or missing session on an API | `401 { "error": "unauthorized" }`, `cache-control: no-store` |
| `next` points off-origin or is malformed | `safeNextPath` rejects absolute URLs, protocol-relative `//`, backslashes, control characters, encoded path separators (`%2f`/`%5c`), `/`, `/login*`, `/api*`, and `/_next*`; the action falls back to `/leads` |
| `OWNER_EMAIL` unset or empty | Fail closed: no session is accepted; a configuration error is logged |
| Auth response caching | Every response that writes auth cookies applies the `@supabase/ssr` 0.12.7 `setAll` second `headers` argument: `Cache-Control: private, no-cache, no-store, must-revalidate, max-age=0`, `Expires`, `Pragma`. `lib/supabase/server.ts` captures those headers on the client and exposes `applyAuthResponseHeaders()` so a Route Handler can put them on its own `Response`; the proxy applies them directly. |
| Server Component tries to write cookies | The server client tolerates the read-only failure; cookie refresh happens in the proxy and in actions/route handlers |

Session cookies are httpOnly, `SameSite=Lax`, and `Secure` in production via `lib/supabase/cookie-options.ts`. M1 has no browser Supabase client: sign-in, sign-out, and refresh all run on the server. If a browser client is added later, revisit the httpOnly setting because a browser client cannot read those cookies.

## M0 spike-gate transition

The M0 `/spike` console is temporary and remains until the day-8 refresh-token sign-off. M1 does not delete it; it adds Supabase auth on top:

- `/spike` and `/api/spike/*` — including `/api/spike/unlock` — now require an owner Supabase session **and** the existing `CRON_SECRET`-derived spike cookie. Both gates must pass.
- `/api/mailboxes/callback` and `/api/cron/poll` stay exempt from Supabase auth because they have their own mechanisms (OAuth state cookie and cron bearer token).
- After M0 is signed off in production, the spike routes, the gate, and the temporary `spike_sends` surface are removed. The `CRON_SECRET` cookie is never carried forward as an auth scheme.

## Verification runbook

Local:

1. Unauthenticated `/leads`, `/sequences`, `/settings`, and `/spike` redirect to `/login?next=...`; static assets and the logo still load.
2. Wrong password shows the generic error. A valid non-owner account is rejected and signed out. The owner lands on `/leads`, or on a validated `next` path.
3. `/api/mailboxes` and `/api/spike/*` (including `/api/spike/unlock`) return JSON 401 without a session — never a 302. `/api/cron/poll` still validates `CRON_SECRET`; `/api/mailboxes/callback` still completes OAuth.
4. Login and logout responses carry the no-store cache headers; session cookies are httpOnly and `Secure` in production.
5. Confirm `app_owner` contains the login user in the Supabase SQL editor. The M1 hardening migration is applied to the linked project (2026-11-15); re-verify with `has_table_privilege` on production: `authenticated` may SELECT, and neither `anon` nor `authenticated` may write.
6. The nav collapses and expands (hover, focus, and explicit toggle), the wordmark appears only expanded, the Settings gear is pinned, the active tab and sub-page are correct, and every placeholder route renders.
7. Inter is computed on `<body>`; only white, black, and `#229DC8` are used; the logo renders; sign-out clears the session.
8. `/spike` still works after owner login plus the `CRON_SECRET` unlock: connect, send, check, and token status.

Production (M1 done):

1. Confirm `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `OWNER_EMAIL`, and the existing variables are set in Vercel. Supabase Auth email provider is on, signups are off, the owner user exists, and Site URL/redirect URLs cover production.
2. Deploy `main`, then repeat the auth, nav, and theme checks on the production URL; confirm API 401s, the OAuth callback, and the cron poll.
3. Re-run the `app_owner` and table-privilege checks against production before exposing authenticated sessions.

M1 is done only when the production checks pass, not when the local checks do.

## Implementation notes

- The proxy matcher excludes Next build output, images, fonts, CSS/JS, and public assets; `/login` and the machine endpoints are exempted in code.
- `/spike` and `/api/spike/*` require both the owner session and the spike gate until the day-8 sign-off; remove the console, gate, and temporary `spike_sends` surface together.
- `safeNextPath` and `isOwnerEmail` are pure modules with unit tests and no `server-only`/`next/headers` imports.
- `lib/supabase/server.ts` captures the `setAll` cache headers and exposes `applyAuthResponseHeaders()` for Route Handlers; `proxy.ts` applies them directly. Next's Server Action response already carries no-cache headers.
