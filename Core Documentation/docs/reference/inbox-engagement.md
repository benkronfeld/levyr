# Inbox and Engagement (M6)

How a reply that already stopped a sequence becomes a readable conversation Ben can answer, and how opens are turned into an engagement view. Product rules: spec §1.5 (Inbox, Engagement); milestone criteria: spec §1.6 M6; endpoints: spec §2.4.

The sending engine and the poll are described in [`sending-engine.md`](sending-engine.md). M6 adds no new write path into sequences: it reads the `events` the poll and the pixel already write, and it writes only `manual_replies`.

## Components

| Piece | Path | Responsibility |
|---|---|---|
| Thread fetch | `lib/gmail/client.ts` — `getThread` | `threads.get?format=full`, payload tree mapped to `GmailThreadPayloadPart`. |
| Body extraction | `lib/gmail/body.ts` | Pure MIME walk: first `text/html`, first `text/plain`, CRLF normalized. |
| Quoted-reply strip | `lib/inbox/quoted-reply.ts` | Pure: cuts the quoted earlier message a client appends to a reply, in HTML and plain text. |
| Inbox repository | `lib/supabase/inbox.ts` | Reply list with sequence/lead context (sender, sequence, relative time; no snippet), thread context lookup, `manual_replies` insert. |
| Reply planner | `lib/inbox/reply.ts` | Pure: recipient, `Re:` subject, `In-Reply-To`, `References` from the thread. |
| Recipient options | `lib/inbox/recipients.ts` | Pure and client-safe: address-list parsing, Reply / Reply all / one-participant options, and resolving a choice. |
| Reply service | `lib/inbox/reply-service.ts` | Opens a thread (context → token → Gmail → view) and sends a reply to the chosen recipients, reconciling ambiguous sends. |
| Reply text | `lib/inbox/reply-text.ts` | Plain-text alternative that keeps paragraph/list breaks, link URLs, and image URLs. |
| Engagement repository | `lib/supabase/engagement.ts` | The sequence's enrollments with lead context (`listSequenceContacts`) and its open + reply events (`listEngagementEvents`). |
| Engagement aggregator | `lib/engagement/aggregate.ts` | Pure: `aggregateEngagement` (per enrollment) and `listContactEngagement` (every contact, replied/opened/none). |
| Routes | `app/api/inbox/**`, `app/api/engagement/route.ts` | Owner-gated JSON. |
| UI | `app/(app)/sequences/inbox/**`, `components/inbox/**`, `app/(app)/sequences/[id]/(detail)/**`, `components/sequences/sequence-{header,tabs,steps,engagement}.tsx` | Two-pane Inbox; the three-tab sequence detail pages. |
| Shared renderer | `components/common/email-body.tsx` | Sandboxed iframe email body used by the Inbox thread. |

## Where the data comes from

Nothing in M6 polls. `/api/cron/poll` already classifies inbound mail and writes:

- reply → `events(type='reply', message_id, enrollment_id, source_message_id, snippet)`, enrollment `replied`, remaining steps cancelled;
- bounce / unsubscribe → their own event types (not shown in the Inbox).

The open pixel writes `events(type='open', message_id, enrollment_id, probable_proxy)`. M6 reads these rows and never touches `messages` or `enrollments`.

`events` carries no sender and no thread id, so the Inbox list joins `messages` (for `thread_id`, `mailbox_id`, `to_email`) and `enrollments → sequences + leads`. The list returns one row per `thread_id`, keeping the newest reply, so a CC'd participant's reply stays in the original conversation instead of appearing as another entry. A reply row is skipped when it cannot open a conversation (no `thread_id`) or name a sender (lead deleted and `to_email` null).

## Unread state

The Inbox nav badge counts conversations that have a reply the owner has not opened. Read state is app-local, in `inbox_reads` (`thread_id` → `read_at`); it never changes Gmail's own read labels.

- A conversation is unread when its newest reply's `events.occurred_at` is later than its thread's `read_at`, or the thread has no row (`isReplyUnread`, `lib/inbox/unread.ts`). A later reply in a thread the owner already opened is therefore unread again.
- `GET /api/inbox/unread` returns `{ count }`; the shell provider (`components/app-shell/inbox-unread.tsx`) polls it once a minute while the tab is visible and refetches on focus, so the badge is current from any page.
- When a conversation finishes loading, the workspace calls `POST /api/inbox/threads/:threadId/read`, which upserts `read_at = now()` and returns the new count; the row's dot and the badge clear without a reload. The same POST runs on a refresh, which also clears replies that arrived since.
- Unread reply rows show a blue dot and a semibold name. A failed mark-read is not retried in place; the next poll or refresh catches up.

## Opening a thread

`GET /api/inbox/threads/:threadId` →

1. `getThreadContext(threadId)` — the newest `messages` row for that thread. It supplies the mailbox (`messages.mailbox_id`, else `sequences.mailbox_id`), the enrollment, and the `to_email`/`rendered_subject` fallbacks. Unknown thread → `404 thread_not_found`.
2. `getMailboxAccess(mailboxId)` — the cached access token; a dead refresh token pauses the mailbox and returns `400 mailbox_not_active`; any other failure returns `502 thread_open_failed`.
3. `getThread(accessToken, threadId)` — full bodies. Gmail 404/410 → `404 thread_not_found`; a revoked token pauses the mailbox and returns `mailbox_not_active`; anything else → `502 thread_open_failed`, so the UI shows friendly copy instead of a raw API error.
4. Each message becomes `ThreadMessageView`: raw `From`/`To`/`Subject`, `Date` parsed to ISO (empty when unparseable), bodies from `extractBodies`, and `isOwn` from the `SENT` label or the mailbox address set. Every message after the first also has its quoted original cut by `stripQuotedReplyHtml`/`stripQuotedReplyText` (`lib/inbox/quoted-reply.ts`): the thread already shows the message being answered, so a reply renders only what its sender wrote. The strip recognizes the Gmail, Yahoo, Outlook, and Apple Mail quote wrappers, the `>`-quoted text block, and the generic "On <date> … wrote:" line; a body that is only a quote is left unchanged rather than emptied.

The reply is anchored on the **last human inbound message** — skipping mailer-daemon/postmaster notices and auto-submitted messages — never one of our own. A reply is always sent by the mailbox that sent the original step, because the thread context is anchored on the stored `messages` row.

### Who receives a reply

`buildReplyOptions` (`lib/inbox/recipients.ts`) follows Gmail:

- **Reply** — the anchor's sender (`Reply-To`, else `From`; the stored `to_email` when neither is usable).
- **Reply all** — that sender in To, and the anchor's other To and Cc addresses in Cc.
- **Only <person>** — any one participant, taken from From, Reply-To, To and Cc across the thread's human messages.

Connected mailbox addresses (and any From address of our own sent messages, so send-as aliases) are excluded, duplicates are removed, and machine addresses are dropped. The choice buttons appear only when there is more than one other participant; the composer always lists the exact To and Cc addresses before sending, and each message in the thread shows its own. Reply all is relative to the anchor, so someone left off the latest message is not included by it (pick them individually). Bcc is never read or sent. Outgoing address headers are bare addresses without display names.

## Sending a reply

`POST /api/inbox/threads/:threadId/reply` `{ body, client_token, recipients? }` — rich HTML, up to 50 000 characters, must contain visible text or an image, plus a browser-generated UUID idempotency token. The composer is the shared TipTap email editor used by templates and sequences, with the subject row and attribute inserter hidden (`TemplateComposer showSubject={false} showAttributes={false}`), so it offers bold, italic, underline, lists, links, image/PDF uploads, and undo/redo.

`recipients` is `{ mode: "reply" | "reply_all" | "only", email?, shown? }`; absent means Reply. The browser never supplies an address to send to: the server rebuilds the options from the live thread, `email` must be a participant (`400 invalid_reply_recipient`), and `shown` (the To/Cc the composer displayed) must equal what was resolved (`409 reply_recipients_changed`, for example when a new message arrived). Both checks run before the token is reserved, so nothing is sent; the composer refreshes the conversation and keeps the draft. Token reconciliation is by Message-ID and happens first, so a retry under a different choice never resends an unconfirmed or sent token.

1. Look up `manual_replies.client_token` first. A `sent` row returns its `gmail_message_id`/`thread_id`/`sent_at` (flagged `replayed: true`); a `failed` row is a definite pre-accept failure, so it is released and the same token retries; a `pending`/`unknown` row is reconciled from the thread and the RFC 822 search and returns the sent message if found, otherwise `409 reply_unknown` (never a blind resend). The composer keeps one token and the draft on `reply_unknown`: pressing **Send** again re-reconciles safely, **Refresh conversation** refetches the thread without unmounting the composer, and **Start over** rotates the token and clears the body only when the user has confirmed nothing was sent. A replay is refetched rather than rendered, because the edited draft may differ from the message that was actually sent. Editing does not rotate the token (a lost-response retry stays idempotent); only a confirmed 200 or Start over rotates it and remounts the editor.
2. Resolve the context and the mailbox; a paused or disconnected mailbox → `400 mailbox_not_active`. A revoked token or an undecryptable token pauses the mailbox and returns the same copy; a transient failure resolving the mailbox or thread → `502 reply_send_failed` (`thread_open_failed` is only the conversation view).
3. `getThreadMetadata` (metadata only, cheaper than full) and build a `ReplyThreadMessage[]`. Gmail 404/410 → `404 thread_not_found`; other failures → `502 reply_send_failed`.
4. `buildReplyPlan` picks the anchor — the last message with `isOwn === false`, skipping mailer-daemon/postmaster and no-reply senders and auto-submitted messages — for the subject and threading headers, and `resolveReplyRecipients` picks To/Cc (above):
   - To/Cc come from the chosen option; `In-Reply-To`/`References` stay on the anchor whoever is chosen;
   - `subject` = a single `Re: ` over the live thread subject with any repeated `Re:`/`Fwd:`/`Fw:` prefixes stripped (250-character cap);
   - `inReplyTo` = the anchor's `Message-ID`;
   - `references` = the anchor's chain plus its own `Message-ID`, de-duplicated, newest 20 kept.
5. There is no suppression check (suppressions were removed on 2026-12-26).
6. The sending mailbox's signature (`mailboxes.signature`) is appended to the authored HTML by `lib/engine/signature.ts`. `buildMessage` emits a **multipart/alternative** message with those threading headers: the authored HTML in Gmail's markup with the answered message quoted under it ([`gmail-format.md`](gmail-format.md)), plus a plain-text alternative, which keeps paragraph/list breaks, link URLs, and image URLs.
7. Reserve the token with a `status='pending'` `manual_replies` row (and the RFC 822 Message-ID) before the one non-idempotent operation. The unique `client_token` index makes a concurrent submission lose the insert; the loser returns the winner's sent result or `409 reply_unknown`.
8. `sendMessage(..., { threadId })` lands it in the same Gmail conversation. Success updates the reserved row to `status='sent'` with the Gmail ids and `sent_at`; a definite failure (auth, 429, sender-side 4xx) sets `status='failed'` and is released for a same-token retry; an ambiguous failure that cannot be confirmed sets `status='unknown'` and returns `409 reply_unknown`. `body` stores the plain-text alternative.

Deliberately absent: the tracking pixel, the unsubscribe footer, `renderEmail`, the claim RPC, the daily cap, and any write to `messages` or `enrollments`. A reply therefore cannot restart a sequence or change its status.

**Failure split.** A definite rejection (auth, 429, sender-side 4xx) records `status='failed'` (best effort) and returns `502 reply_send_failed`; the composer keeps the draft, and a retry with the same token releases that row and tries again. An **ambiguous** failure (network/timeout, 408, 5xx, a malformed 200) may follow Gmail accepting the message, so `sendReply` re-reads the thread for `built.rfc822MessageId` (not subject to search-index lag), then falls back to `findMessageByRfc822Id`. If found, it records sent; if not, it records `unknown` and returns `409 reply_unknown` with copy telling the user to press Send again to re-check (or refresh the conversation) and to use Start over only after confirming nothing was sent — it is never reported as a definite failure. A post-send row update that fails leaves the row `pending`; a later retry reconciles it from the stored RFC 822 id.

## Staying out of the poll

`classifyMessage` already marks a message `own` when it carries the `SENT` label, when its Gmail id is in `ownMessageIds`, or when its sender is one of the connected mailbox addresses. A Levyr reply satisfies the first and third. `getPollContext` also adds `manual_replies.gmail_message_id` (last 60 days) to `ownMessageIds` as defence in depth. A reply sent from the Gmail UI behaves the same way.

## The sequence detail tabs

`app/(app)/sequences/[id]/(detail)/` groups four routes under one `layout.tsx`, which renders `SequenceHeader` (name, status, created date, pause/resume, draft edit, delete) and `SequenceTabs`:

| Tab | Route | Content |
|---|---|---|
| Overview | `/sequences/[id]` | Sender mailbox, sending days, window, timezone, audience lists, current state, opt-out line, then a simple step timeline (Opener / Follow-up label, template name when present, and the wait before each step; no email content). |
| Performance | `/sequences/[id]/performance` | The `SequencePerformance` grid: scheduled, sent, opened, open rate, sent to, replied, reply rate, active and total enrollments. |
| Engagement | `/sequences/[id]/engagement` | Every contact, replied / only opened / not engaged, with last activity. |

The draft editor (`/sequences/[id]/edit`) sits outside the group so it keeps its own full-page layout.

## Engagement

There is **no standalone Engagement page** — it duplicated the Inbox and added a nav item for a read-only signal. The Engagement tab lists **every contact in the sequence**, whether or not they engaged:

- `opens` — `type='open'` events; `proxyOpens` — those with `probable_proxy` (Google image proxy, Apple Mail privacy, a fetch within 15 seconds of send);
- `replied` — any `type='reply'` event;
- `lastActivityAt` — the newest open **or** reply, `null` when the contact never engaged.

`listContactEngagement(contacts, events)` merges `listSequenceContacts` (the sequence's enrollments, name from `leads` and email falling back to `messages.to_email`) with the event aggregate, so a contact with no events becomes a `none` row. Rows sort replied → opened → none, then newest activity, then name.

Each row shows a `Replied` badge (emerald), an `Opened` badge (brand blue, `×N` when above one), or `Not engaged` (gray), plus relative last activity. Proxy opens get a tooltip rather than a second column. A draft has no enrollments, so the tab shows `No contacts in this sequence.`. Opens remain a soft signal (spec §1.4); the reply badge is the real metric. `GET /api/engagement?sequence_id=` exposes the **engaged-contact** aggregation over JSON (one row per enrollment with at least one open or reply, matching spec §2.4); the tab's every-contact view is built server-side from `listSequenceContacts`.

## Rendering email HTML

A message body is rendered in `<iframe srcdoc sandbox="allow-same-origin allow-popups">`:

- `allow-same-origin` lets the parent read `contentDocument.scrollHeight` to size the frame; **`allow-scripts` is never granted**, so nothing in the email can execute.
- The document carries `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:` — no scripts, no remote images (tracking pixels do not fire), inline styles still work.
- A regex pass strips `<script>`/`<style>` blocks, `on*=` handlers, `javascript:` URLs, and remote `<img src>` as defence in depth. The CSP is the boundary; the regex is not.
- No HTML → the plain-text part in a `<pre>`; neither → "This message has no readable body."

## Operational notes

- Migrations `20261119120000` (client token) and `20261119130000` (RFC 822 id and `pending | sent | failed | unknown` check) support these paths; both are applied to the linked project (2026-11-19). The poll's 5-minute cadence is what bounds the "reply appears within ~6 minutes" criterion.
- Indexes already cover the reads: `events(type, occurred_at desc)` for the reply list and `events(enrollment_id, occurred_at desc)` for aggregation. At single-user volume a `messages(thread_id)` lookup needs no index.
- Both pages filter through a `?sequence_id=` URL parameter (server-side); the filter lists every sequence, whatever its status, so finished sequences stay reachable.
- `GET /api/inbox`, `GET /api/engagement`, and both thread routes are owner-gated; `/api/*` is protected by `proxy.ts` and re-checked by `apiOwnerGate()`.
- Replies are not counted in the mailbox daily cap and are not claimed by the tick; the queue is untouched.
