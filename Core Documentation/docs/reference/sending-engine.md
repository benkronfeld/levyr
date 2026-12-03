# Sending engine (M4)

How a queued sequence message becomes an email, how failures are handled, and how replies/bounces stop a sequence. Product rules: spec §1.4 and §2.2; milestone criteria: spec §1.6 M4.

## Components

| Piece | Path | Responsibility |
|---|---|---|
| Claim RPC | `supabase/migrations/20261201160000_message_review_delay.sql` + `20261202140000_message_review_window_end.sql` (replaces `20261115190000`, `20261116090000`, `20261116140000`) | One transaction selects, locks, marks `sending`, stamps the RFC 822 Message-ID, and pushes the mailbox gap; a due message normally waits two minutes for review, shortened to the time remaining near the window close. |
| Tick | `app/api/cron/tick/route.ts` | Cron-secret endpoint: reconcile stuck sends, claim, send, report. |
| Preflight | `lib/engine/preflight.ts` | Enrollment still active, suppression, prior-thread reply re-check, recipient shape. |
| Render | `lib/engine/render.ts` | Attribute substitution with HTML escaping, subject sanitation, plain-text fallback, pixel. |
| Send | `lib/engine/send.ts` | Fetch access token, build MIME, call Gmail, map outcomes. Never retries blindly. |
| Thread decision | `lib/engine/thread.ts` | Pure rule: a blank custom follow-up subject replies in the latest sent thread; anything else starts a new one. |
| After-send | `lib/engine/after-send.ts` | Persist ids, advance `current_step`, schedule the next step or complete the enrollment. |
| Reconcile | `lib/engine/reconcile.ts` | Rows stuck in `sending` > 10 minutes are proven sent/not sent by RFC 822 lookup. |
| Poll upgrade | `lib/spike/check-mailbox.ts`, `lib/poll/*` | Writes `events`, stops enrollments, suppresses on reply/bounce/unsubscribe. |
| Pixel | `app/api/t/o/[token]/route.ts`, `lib/tracking/*` | Public 1×1 GIF, open events, proxy heuristic, own-view suppression. |

## Claim guarantees

`claim_due_message()` is `SECURITY DEFINER` and executable only by `service_role`. It only returns a message whose enrollment and sequence are `active`, whose mailbox is `active`, that has been due for at least two minutes (`scheduled_at <= now() - interval '2 minutes'`, an automatic review window for the Engagement tab; in the final two minutes of the send window the wait shortens to the time remaining, so a late message still sends that day; a retried message's `scheduled_at` is already past, so `next_attempt_at` still governs it), outside the mailbox gap, inside the sequence's selected ISO send days (any of 1–7; weekends included) and send window (sequence timezone, end-exclusive), and under the mailbox's daily cap counted in the global settings timezone. It locks `messages` and `mailboxes` with `FOR UPDATE OF m, mb SKIP LOCKED`, sets `status='sending'`, increments `attempts`, records `claimed_at` and `mailbox_id`, generates `rfc822_message_id` when absent, and sets `next_send_not_before = now() + random(min..max gap)`.

One message is claimed per tick. At the default 2–5 minute gap this is already above the per-mailbox ceiling and avoids bursts.

## Send and failure policy

- Record-before-send: the claim already persisted `sending` and the RFC 822 id.
- `sendMessage` never auto-retries. Outcome mapping:
  - success → persist `gmail_message_id`, `thread_id`, `sent_at`, rendered subject/body/text, and `after_send_pending=true`; then schedule.
  - **429** → retry at +60s/+300s (three attempts total; nothing was accepted).
  - **network error/timeout (no status), 408, 5xx** → **ambiguous**: one RFC 822 lookup; found → sent; not found → the row stays `sending` for reconciliation. Never resent.
  - **401 or a permission 403** → mailbox `paused`, message requeued without consuming an attempt. A **403 rate limit** is retried.
  - other 4xx → `failed`, remaining cancelled, enrollment `stopped`, **no** suppression (the DSN/reply poll supplies bounce suppression).
- Reconciliation: rows `sending` with `claimed_at` older than 10 minutes are looked up in Gmail Sent by `rfc822msgid:`. Found → marked sent and advanced; after three failed confirmations → `failed` (`send_unconfirmed`) and the enrollment stops. Never resent.
- After-send recovery: the next step is inserted with an idempotent upsert keyed on `(enrollment_id, step_id)`, so overlapping reconciliation cannot duplicate a follow-up. A sent row keeps `after_send_pending=true` until scheduling or completion finishes; the tick re-runs after-send for those rows, so a transient DB failure cannot silently stall a sequence.

## Threaded follow-ups

A custom follow-up step (position > 0) with **no subject of its own** replies in the Gmail thread of the enrollment's most recent sent email. `lib/engine/thread.ts` decides the thread plan before rendering: `hasSubjectSource` treats a blank `template_subject`/`subject_override` as no subject, and `resolveThreadPlan` returns `reply` with the anchor's already-rendered subject, its `thread_id`, and its RFC 822 Message-ID as `In-Reply-To`/`References`. A step with any subject source, and every opener, keeps `new_thread`. The anchor is `getLatestSentMessage(enrollmentId)`; a blank follow-up with no usable anchor fails as `thread_anchor_missing` (enrollment stopped), and a transient anchor read failure requeues the claim without consuming an attempt. Template steps always take the template's subject, so clearing the subject in template mode reverts on save. The wizard shows the placeholder only on custom follow-ups, and the preview reuses each lead's previous rendered subject. `20261118140000_m5_thread_followups.sql` (function replacement, applied to the linked project on 2026-11-18) relaxes `replace_sequence_steps()` to accept a blank custom subject on a follow-up.

## Rendering

Step overrides win over the template. The six template attributes are resolved once; **only interpolated attribute values are HTML-escaped** (authored HTML and fallbacks are trusted). The subject is single-line, whitespace-collapsed, capped at 250. The body is sent as `multipart/alternative` (plain text from `emailHtmlToText`, which keeps paragraph and list breaks, plus the HTML), with the tracking pixel appended last when `PIXEL_BASE_URL` is set. At the last point before encoding, `formatEmailHtml` (`lib/email/html.ts`) wraps the HTML in the shared email document styling — Arial 14px, 1.4 line height, and one blank line between paragraphs — so the sent message matches a normally composed email instead of inheriting each client's `<p>` margins. Inbox replies get the same wrap. The sending mailbox's signature (`mailboxes.signature`, edited by clicking its address in Settings > Mailboxes) is appended to both the HTML and plain-text parts by `lib/engine/signature.ts`, after the message and before the opt-out footer; an empty signature adds nothing. When the sequence has `include_optout` on, an unsubscribe footer (`Don't want these emails? Unsubscribe: <PIXEL_BASE_URL>/u/<tracking_token>`) is appended to both the HTML and plain-text parts, ahead of the pixel; without `PIXEL_BASE_URL` neither is added. Reply-text “stop”/“unsubscribe” remains a second unsubscribe path.

## Polling

One poller and one history cursor per mailbox. The existing cursor logic (`sliceHistoryRecords`, CAS `updateHistoryIdIfCurrent`) is unchanged. For each classified message the poll matches a recent sent message/enrollment (thread id → threading headers → sender email → failed-recipient email → snippet → normalized subject), then:

- reply → `events(reply)`, enrollment `replied`, remaining steps cancelled;
- bounce → `events(bounce)`, enrollment `bounced`, suppression, cancel;
- unsubscribe/“stop” → `events(unsubscribe)`, enrollment `stopped`, suppression, cancel;
- `own` and auto-replies are ignored.

A reply or bounce matched to a **completed** enrollment records the event but never changes the status. The “stop” matcher requires a bare stop or an explicit “stop emailing/sending/contacting…”, so ordinary prose is not treated as an opt-out. `events(source_message_id)` is unique so overlapping polls cannot duplicate an event. `spike_sends` continues to be recorded until the M0 day-8 sign-off.

## Open pixel

`/api/t/o/<token>` always returns a 43-byte transparent GIF (unknown or malformed token included), strips an optional `.png`, and writes an `open` event only when the token matches a message. Requests carrying an owner Supabase cookie are not recorded. `probable_proxy` is set for known proxy user agents, prefetch/preview purpose headers, or a fetch within 15 seconds of send. `HEAD` never writes. The proxy treats `/api/t/o` and `/u` as public.

`/u/<token>` (M5) uses the same token but resolves it only to a **sent** message. The page load never unsubscribes — mail scanners prefetch links — and shows the recipient address with an Unsubscribe button. The bound Server Action re-resolves the token, adds the email to `suppression` (reason `unsubscribe`), inserts one `unsubscribe` event deduped by `source_message_id = optout:<message id>`, stops the enrollment unless it is already `stopped`/`completed`, cancels remaining scheduled steps, then revalidates and redirects so the page shows “You are unsubscribed.” Invalid, unknown, and unsent tokens all render the same not-valid message.

## Operational notes

- Supabase cron: `gatherer-tick` every minute and `gatherer-poll` every five minutes, both with `Authorization: Bearer $CRON_SECRET`.
- Settings (mailbox caps, timezone, gaps) are read live by the claim, so an edit applies to the next tick.
- `PIXEL_BASE_URL` must be set for pixels and opt-out links to render; without it neither is injected.
- `20261115200000_m4_engine_hardening.sql` (after-send flag, its index, and the unique next-step key) and `20261116090000_m5_sequences.sql` (paused-aware claim, launch/step RPCs) are applied to the linked project. `20261118140000_m5_thread_followups.sql` (blank custom follow-up subject in `replace_sequence_steps()`) is applied to the linked project (2026-11-18).
- M4 was verified without sending real email (claim RPC, seeded poll application, pixel, Settings, DB constraint). M5's sequence UI, launch, pause, and opt-out flow were verified locally on 2026-11-16; the live send, stop-on-reply, bounce, retry, and unsubscribe-footer observation remain the first real 3-step sequence.
- The claim skips a paused sequence, and preflight requeues a claim if the sequence paused between claim and send, so nothing consumes an attempt or sends after a pause.
