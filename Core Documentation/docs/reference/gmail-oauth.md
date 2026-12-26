# Gmail OAuth and the M0 Spike

> **Purpose:** Explain the Gmail connection, token handling, history cursor, and message classification as implemented for M0, including the failure modes that are easy to miss when reading the code.
>
> **Scope:** OAuth flow and redirects, token encryption, mailbox lifecycle, access-token caching, `history.list` cursor and expiry fallback, classifier precedence, bounce matching, the temporary spike gate and table, and the day-8 refresh-token check. Product requirements live in `Levyr-project-spec.md` §1.6 (M0) and §2.2; milestone state lives in `project_status.md`.
>
> **Maintenance:** Update this document whenever the Gmail adapter, token envelope, classifier, or spike routes change. It describes what exists in the working tree, not what is only specified.

## Code map

| Concern | Files |
|---|---|
| OAuth URLs, code exchange, refresh | `lib/gmail/oauth.ts` |
| Gmail REST calls (profile, send, history, metadata) | `lib/gmail/client.ts` |
| MIME/RFC 822 message construction | `lib/gmail/mime.ts` |
| History expiry detection and page de-duplication | `lib/gmail/history.ts` |
| Message classification | `lib/gmail/classify.ts` |
| Spike-send matching | `lib/gmail/match.ts` |
| Error shape and `invalid_grant` detection | `lib/gmail/errors.ts` |
| Token envelope | `lib/crypto/token-cipher.ts`, `lib/crypto/server-key.ts` |
| Spike gate token and cookie verification | `lib/crypto/spike-gate.ts`, `lib/spike/guard.ts` |
| Access-token cache and mailbox pause | `lib/spike/access.ts` |
| Request validation | `lib/spike/schema.ts` |
| Route handlers | `app/api/mailboxes/**`, `app/api/spike/**` |
| Console UI | `app/spike/page.tsx`, `unlock-form.tsx`, `dashboard.tsx` |
| Temporary schema | `supabase/migrations/20261115054837_m0_spike.sql` |

## OAuth sequence

1. The browser opens `GET /api/mailboxes/connect` (optionally `?login_hint=<address>`).
2. The route requires the spike gate cookie, creates a 32-byte random state nonce, and redirects to Google's authorization endpoint. The nonce is also stored in an httpOnly cookie named `gatherer_oauth_state`, scoped to `/api/mailboxes`, with a 10-minute lifetime, `SameSite=Lax`, and `Secure` in production.
3. Google returns to `GET /api/mailboxes/callback` with `code` and `state`.
4. The callback compares `state` to the cookie and clears the cookie on **every** response, success or failure. It then exchanges the code, requires a refresh token, requires that both Gmail scopes were granted, calls `users.getProfile` for the address and initial `historyId`, encrypts the refresh token, and upserts the mailbox. If the connected address is the owner's email, it then saves the Google photo to the owner's auth `user_metadata` (best effort; `lib/auth/google-avatar.ts`).
5. The callback redirects to `/spike?connected=<address>` or `/spike?error=<code>`. Google error codes are mapped through an allowlist (`access_denied`, `admin_policy_enforced`, `invalid_scope`, `invalid_request`, `server_error`, `temporarily_unavailable`); anything else collapses to generic codes.

Authorization parameters are fixed in `buildAuthUrl`:

| Parameter | Value | Why |
|---|---|---|
| `scope` | `gmail.send`, `gmail.readonly`, `userinfo.profile` | The two Gmail scopes are required (frozen `GMAIL_SCOPES`). `userinfo.profile` (`PROFILE_SCOPE`) is optional and only supplies the account photo |
| `access_type` | `offline` | Request a refresh token |
| `prompt` | `consent select_account` | Force a refresh token on re-consent and allow choosing the Google account |
| `include_granted_scopes` | `true` | Incremental consent semantics |
| `login_hint` | Optional | Only forwarded after trimming; rejected if longer than 320 chars or containing whitespace/control characters |

The callback route is the one M0 route not gated by the spike cookie. It is protected by the state-cookie CSRF check instead. All routes export `runtime = "nodejs"` and `dynamic = "force-dynamic"` so they are never statically optimized and always run in the Node runtime, which the crypto and Supabase clients require.

### Redirect matrix

`GOOGLE_REDIRECT_URI` is a single configured value per environment, and the same value is sent to Google at both the authorization and token-exchange steps. Google accepts a redirect only if it exactly matches an authorized URI on the OAuth client.

| Environment | `GOOGLE_REDIRECT_URI` | Where it is set |
|---|---|---|
| Local | `http://localhost:3000/api/mailboxes/callback` | local `.env` |
| Production | `https://<production-domain>/api/mailboxes/callback` | Vercel environment variables |

The setup checklist records both URIs as configured (D.4). The app is now deployed; the local OAuth leg has been exercised, and the production leg is ready for the M0 production mailbox round trip. The callback route constructs its redirect target from the incoming request origin, but the OAuth redirect URI itself always comes from the environment and is never derived from request headers.

Two failure modes look different:

- A URI that is not registered on the OAuth client fails at Google with `redirect_uri_mismatch` before the callback runs.
- A URI that **is** registered but points at a different origin than the app you are using (for example a production URI in a local `.env`) sends the browser to the other deployment, where `/api/mailboxes/callback` may not exist — a bare 404. Even if it exists there, the `gatherer_oauth_state` cookie was set on the starting origin and will not be sent, so the state check fails. In development, `/api/mailboxes/connect` now refuses with a `redirect_uri_mismatch` JSON error and the expected local URI before redirecting to Google.

## Token encryption

- Algorithm: AES-256-GCM. Envelope: `v1:<iv>:<tag>:<ciphertext>`, each binary part unpadded base64url. IV is 12 bytes, tag 16 bytes, key 32 bytes.
- AAD: `gatherer:refresh-token:v1` binds the ciphertext to this purpose.
- Key parsing accepts 64 hex characters or standard/URL-safe base64. Parsing is lazy and memoized only after success, so `next build` never needs the secret. Any parse or decrypt failure is a `TokenCipherError` whose message contains no plaintext or key material.
- **The key is immutable in practice.** Changing `TOKEN_ENCRYPTION_KEY` after a mailbox connects makes every stored refresh token undecryptable. The code reacts by pausing the mailbox, but recovery requires reconnecting it and re-running OAuth. Never rotate the key casually.

## Mailbox lifecycle

Statuses come from the initial schema's `mailbox_status` enum: `active`, `paused`, `disconnected`.

- **Insert on first connect:** address, encrypted refresh token, `history_id` from the profile, status `active`, and `token_issued_at = now()`.
- **Reconnect (same address):** replaces the refresh token, sets status `active`, and refreshes `token_issued_at`. It deliberately preserves `daily_cap`, `created_at`, `next_send_not_before`, and an existing `history_id`, so reconnecting does not reset the daily limit or skip history events.
- **Automatic pause:** a failed refresh that looks like `invalid_grant`/`invalid_credentials` (or a decryption failure) sets status `paused`. The `/spike` UI then shows a Reconnect link for that mailbox, and the send/check routes reject it with `mailbox_not_active`.
- **`disconnected`:** the enum value exists, but no M0 route sets it. Disconnect is a later Settings feature (M4).

There are four pause reasons in practice: the refresh token was revoked, the OAuth client was revoked or misconfigured, the Google project's consent screen went back to Testing and the 7-day token expired, or `TOKEN_ENCRYPTION_KEY` no longer decrypts the stored envelope.

## Access-token cache

`lib/spike/access.ts` keeps a per-process `Map` of access tokens. An entry is reused for at most 60 seconds and never within 60 seconds of its reported expiry, whichever comes first. The cache is per serverless instance and is not shared; it exists to avoid a token refresh on every request in a short sequence, not as durable storage.

On a cache miss the module decrypts the refresh token, calls Google's token endpoint, and stores the new access token. Refresh failures are classified before surfacing:

- `TokenCipherError` → pause, then rethrow.
- `invalid_grant`/`invalid_credentials` → pause, then rethrow.

A successful refresh does not rotate the stored refresh token; Google's refresh response normally omits one, and the stored envelope stays as-is. `forceMailboxRefresh` bypasses the cache and is used only by the token-status check.

## History cursor and the 404 fallback

`mailboxes.history_id` is the cursor. Every mailbox gets an initial value from `users.getProfile` during OAuth.

`GET /api/spike/check?mailbox_id=...`:

1. If `history_id` is null (only possible for a row that predates the connect flow), it takes a fresh `historyId` from the profile and stores it without replaying history.
2. Otherwise it calls `history.list` with `startHistoryId` and `historyTypes=messageAdded`, capped at 20 pages / 500 message references, and fetches metadata for at most 100 messages.
3. It advances the cursor with a compare-and-swap (`updateHistoryIdIfCurrent`) against the value it read. If another request advanced it first, the write is a no-op and the other value wins, so a slow check can never rewind the cursor.
4. If `history.list` reports an expired/unknown cursor (HTTP 404, or an `invalidArgument` that names `startHistoryId` with an invalid/expired/too-old reason), it resets the cursor from a fresh `profile.historyId` and sweeps recent mail with `in:anywhere newer_than:2d` (up to 100 messages). The sweep is a safety net, not a full replay of the two days.

Metadata is fetched with a fixed header list: `From`, `To`, `Subject`, `Message-ID`, `In-Reply-To`, `References`, `Auto-Submitted`, `Content-Type`, `X-Failed-Recipients`, `Date`. Message bodies are never fetched. Snippets come from Gmail's metadata response and are truncated to 300 characters in the check response.

Known spike limits: polling records reply/bounce timestamps on `spike_sends` but does not write `events`, update enrollments, or touch suppression; it has no de-duplication beyond the cursor, so re-running a check after a manual cursor reset can re-record the same detection. Both are expected to be replaced by the M4/M6 polling design.

## Automatic polling

Reply and bounce tracking is automatic — the manual button exists only for an immediate answer.

- `POST /api/cron/poll` authenticates with `Authorization: Bearer $CRON_SECRET` using a constant-time comparison (`lib/cron/auth.ts`); a missing or wrong header returns 401.
- Supabase `pg_cron` calls it every five minutes. For each mailbox with status `active`, it runs the same `checkMailbox` function as `/api/spike/check`, capped at 50 new messages per mailbox per run to stay inside the function time limit.
- Replies and bounces are matched and persisted on `spike_sends`. A mailbox that is paused or has an invalid grant is reported in the JSON summary and does not stop the other mailboxes.
- The response is a per-mailbox summary (`ok`, `expired`, `truncated`, `inspected`, `replies`, `bounces`, or an error code). The endpoint always returns JSON with `no-store`.
- The `/spike` page refreshes itself every minute and when the tab regains focus, so the operator never has to press Reload. "Check now" is a convenience, not a requirement.
- Local development has no Supabase cron reaching it; use "Check now" or call the endpoint with the secret when testing locally.

## Classifier precedence

`classifyMessage` is a pure function with a fixed, load-bearing order. The first matching rule wins.

| Order | Kind | Rules (first match within the group wins) |
|---|---|---|
| 1 | `own` | `SENT` label; message id equals a spike's `gmail_message_id`; sender address is one of the connected mailboxes |
| 2 | `bounce` | From contains “mail delivery subsystem”; sender local-part is `mailer-daemon` or `postmaster`; `X-Failed-Recipients` present; `Content-Type: multipart/report` with `report-type=delivery-status` or `failure`; subject matches a delivery-failure pattern |
| 3 | `ignore` (automatic) | `Auto-Submitted` present with any value other than `no` — vacation responders and read receipts |
| 4 | `unsubscribe` | Subject, then snippet, matches opt-out language (`unsubscribe`, `opt out`, `remove me`, `do not email`, `take me off`) |
| 5 | `reply` | `In-Reply-To` or `References` present; subject starts with `Re:`; message is in a thread we recorded |
| 6 | `ignore` | No signal |

Consequences worth remembering:

- A bounce inside a known thread is still a bounce, because bounce precedes reply.
- One of Ben's own replies is still `own`, even if it starts with `Re:`.
- `Auto-Submitted` with any value other than `no` (`auto-replied`, `auto-generated`) is classified **`ignore`**, after the bounce rules and before unsubscribe/reply. Vacation responders and read receipts carry threading headers and often a `Re:` subject, so without this rule they would look like human replies and, in M4, stop a sequence. A mailer-daemon message with `Auto-Submitted` is still a bounce because the bounce rules run first.
- Because a connected mailbox's address is `own`, mail forwarded between Ben's mailboxes is not counted as a reply.

## Bounce matching

`matchSpike` only considers replies and bounces. Within each rule, the newest spike wins.

1. **Thread id equality.** Works for replies and for DSNs that stay in the original thread.
2. **`X-Failed-Recipients` contains the spike's `to_email`.**
3. **Snippet contains the spike's `to_email`.**
4. **`In-Reply-To`/`References` contains the spike's generated RFC 822 `Message-ID`** (angle brackets stripped).
5. **Normalized subject equality.** Normalization strips repeated leading `re:`/`fwd:`/`fw:` markers and collapses whitespace.

The ordering exists because **delivery failure notices frequently arrive in a new thread**, so a thread-id-only matcher would miss the very bounce M0 must prove. The fallbacks use evidence the DSN itself carries: the failed recipient header, the quoted recipient address in Gmail's snippet, and the original `Message-ID` in the threading headers. Subject equality is last because it is the weakest signal.

## Send path

`POST /api/spike/send` validates with Zod (`mailbox_id` UUID, `to` email up to 320 chars, single-line subject up to 200 chars, body up to 20,000 chars), rejects a mailbox that is not `active`, and builds the MIME message locally:

- Headers: `From`, `To`, `Subject` (RFC 2047 encoded if non-ASCII), `Date` (UTC), and a generated `Message-ID` of the form `<uuid@domain>` derived from the From address.
- Optional `In-Reply-To` and `References` are supported by the builder, though the spike send route does not use them.
- Header injection is rejected by a CR/LF check on every header value.
- Body: the typed lines as a `multipart/alternative` text and HTML pair, encoded like every other send ([`gmail-format.md`](gmail-format.md)).

Ordering is the safety property:

1. Build the message and insert a `spike_sends` row with status `sending` **before** calling Gmail. The row stores the RFC 822 `Message-ID`.
2. Refresh/read the access token and send through `users.messages.send`.
3. On success, mark the row `sent` with Gmail's `id` and `threadId`.
4. `users.messages.send` is **never retried automatically** — a lost response to a non-idempotent send could deliver twice.
5. A definite failure (4xx) marks the row `failed` and returns 502. An **ambiguous** failure (network error, timeout, 429, 5xx) is reconciled first by searching Gmail for the stored `rfc822msgid:`; if found, the row is marked `sent` and the route returns 200 with `reconciled: true`. If not found, the row stays `sending`, the UI shows a prominent “status unknown, do not resend” warning, and the route returns 202 with `ambiguous: true`.
6. If the send succeeds but the persistence update fails, return **200** with `persisted: false` plus the Gmail ids and RFC 822 id. The UI shows a red “was sent but not saved” warning and tells the operator not to resend. This is the no-double-send rule applied to the spike.

A crash between the insert and the Gmail call leaves a `sending` row with no Gmail ids. Nothing in M0 reconciles those rows; the M4 crash-recovery path (search Gmail Sent for the stored `rfc822_message_id` before retrying) is the design for that case.

## Spike gate

The M0 console is temporary and is not the M1 auth boundary. It is gated by a signed cookie derived from `CRON_SECRET`:

- `POST /api/spike/unlock` with `{ key }` compares the submitted key to `CRON_SECRET` in constant time (both sides are SHA-256 hashed first so unequal lengths cannot throw). A wrong key returns 401; a correct key issues the gate cookie. There is deliberately no GET variant, so the secret never appears in a URL, browser history, or request log.
- The cookie `gatherer_spike` contains `v1:<expiresAtEpochSeconds>:<HMAC>` where the HMAC-SHA256 is over `gatherer-spike-gate-v1:<expiry>` keyed by `CRON_SECRET`. It is httpOnly, `SameSite=Lax`, path `/`, 12 hours, and `Secure` in production. The raw secret is never stored in the cookie.
- `isSpikeUnlocked` verifies the signature and expiry; a present-but-forged or expired cookie fails.
- Unlock attempts are limited to 5 per minute per client IP using an in-process `Map`. Vercel instances do not share it, so this is best-effort abuse friction, not a security boundary.

Every other M0 route (`/api/mailboxes`, `/api/mailboxes/connect`, `/api/spike/send`, `/api/spike/check`, `/api/spike/token-status`, and the `/spike` page's data load) checks the gate and returns 401 `{ "error": "locked" }` when it is absent. All responses are `Cache-Control: no-store`.

In M0, `CRON_SECRET` serves two independent checks: the temporary spike gate and the `Authorization: Bearer` auth on `/api/cron/poll`. The gate and the cron auth are separate code paths even though they use the same value; rotating the secret invalidates both. In M4 the same cron auth guards `/api/cron/tick`.

## Temporary schema additions

`20261115054837_m0_spike.sql` adds:

- `mailboxes.token_issued_at timestamptz not null default now()` — an additive deviation from spec §2.3, used only to report token age for the day-8 check. Reconnecting refreshes it.
- `spike_sends` — the spike's record of what it sent, so replies and bounces can be matched across page reloads and serverless restarts. Columns: `id`, `mailbox_id`, `to_email` (`citext`), `subject`, `rfc822_message_id` (unique), `gmail_message_id`, `thread_id`, `status` (`sending`/`sent`/`failed`), `error`, `reply_detected_at`, `reply_thread_id`, `bounce_detected_at`, `bounce_gmail_message_id`, `created_at`. Indexes on `thread_id` and `to_email`.
- RLS is enabled with an owner-only `for all` policy using `is_owner()`, and `authenticated` receives `SELECT`. Server writes continue to use the service-role key.

The migration is applied to the linked Supabase project. `spike_sends` is explicitly temporary: it is folded into `messages` (or dropped) when the M4 sending engine lands. `token_issued_at` is intended to survive as refresh-token monitoring.

## Reuse in M4 and M6

- **M4 (scheduler/sending):** `buildMessage`, `sendMessage`, `GmailApiError` (retryable vs auth), `getMailboxAccess` (cache + pause on dead grant), and the record-before-send ordering. `spike_sends` is replaced by `messages`/`events`; `rfc822_message_id` remains the crash-reconciliation key.
- **M6 (polling):** `listHistory`, `getMessageMetadata`, `classifyMessage`, `isExpiredHistoryError`, and the compare-and-swap cursor. The poll will write `events`, update enrollments and suppression, and reuse the same own/bounce/unsubscribe/reply precedence. The matcher needs to generalize from spike rows to enrollment/thread records.
- **M1 (auth):** the spike gate is deleted or sealed off; Supabase Auth middleware becomes the access control. Do not carry the `CRON_SECRET` cookie forward as an auth scheme.

## Day-8 refresh-token runbook

The M0 criterion is that OAuth consent is “In production” and a refresh token survives more than 7 days.

1. **Day 0:** unlock `/spike` and connect each mailbox. Confirm both appear as `active` with a `history_id` and a fresh `token_issued_at`. For milestone sign-off, the authoritative connect happens on the deployed app once it ships; a later connect from either environment starts a new 8-day window.
2. **Days 0–7:** do not reconnect either mailbox, from local or production. Reconnecting replaces the stored token and resets `token_issued_at`, which hides exactly the survival evidence this check is for.
3. **Day 8 or later:** for each mailbox, click **Test refresh token** on `/spike` (or `POST /api/spike/token-status` with `{ "mailbox_id": "..." }`). Success is HTTP 200 with `refresh_ok: true` and `age_days >= 7`.
4. **On failure:** HTTP 409 with `error: "invalid_grant"` or `token_unreadable` and `paused: true` means the grant or key is dead. A common cause is the consent screen reverting to Testing, where refresh tokens expire after 7 days. Fix the Google configuration, reconnect, and restart the 8-day clock.

**Shared database warning:** local development and the deployed app use the same linked Supabase project. A connect from either URL writes the same `mailboxes` row. Complete the authoritative connect once at the start of the window and do not repeat it in either environment before day 8. For milestone sign-off, run the checks from the deployed app; it can use the row already stored, and only the *deployed* verification counts toward M0.

## Security notes

- The refresh token never reaches the browser: `GET /api/mailboxes` serializes an explicit public shape, and the server row type that includes `refresh_token_enc` is server-only.
- Do not log tokens or key material. Route error logs record only the pipeline stage and the error class/status/reason.
- The OAuth callback is CSRF-protected by the state cookie and is the only route not gated by the spike cookie apart from the unlock route itself. It does not accept a redirect target from the request; it always returns to `/spike`.
- The spike gate protects a temporary internal console. It is not multi-user auth, has no session revocation, and shares its secret with the future cron endpoints, so rotate `CRON_SECRET` and redeploy if the console value leaks.
- Treat `TOKEN_ENCRYPTION_KEY` as write-once. Back it up in the password manager before the first mailbox connects.
