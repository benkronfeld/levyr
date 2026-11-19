-- Reconcile a crashed or ambiguous Inbox reply from its thread, and pin the
-- reply lifecycle states. Additive: no RLS, policy, or grant changes.
alter table public.manual_replies
  add column if not exists rfc822_message_id text;

comment on column public.manual_replies.status is
  'pending | sent | failed | unknown';

alter table public.manual_replies
  drop constraint if exists manual_replies_status_check;

alter table public.manual_replies
  add constraint manual_replies_status_check
  check (status in ('pending', 'sent', 'failed', 'unknown'));
