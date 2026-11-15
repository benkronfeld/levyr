-- M0 Gmail connection spike.
--
-- Temporary surface: spike_sends exists only so the spike can match replies and
-- bounces to the email that produced them across page reloads and serverless
-- restarts. It is folded into `messages` (or dropped) when the M4 sending engine
-- lands. `mailboxes.token_issued_at` is an additive column used by the day-8
-- refresh-token check; it is not part of spec 2.3.

set search_path = public, extensions;

alter table mailboxes add column token_issued_at timestamptz not null default now();

create table spike_sends (
  id uuid primary key default gen_random_uuid(),
  mailbox_id uuid not null references mailboxes(id) on delete cascade,
  to_email citext not null,
  subject text not null,
  rfc822_message_id text not null unique,
  gmail_message_id text,
  thread_id text,
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  error text,
  reply_detected_at timestamptz,
  reply_thread_id text,
  bounce_detected_at timestamptz,
  bounce_gmail_message_id text,
  created_at timestamptz not null default now()
);

create index spike_sends_thread_idx on spike_sends (thread_id);
create index spike_sends_to_idx on spike_sends (to_email);

alter table spike_sends enable row level security;

create policy "Owner only" on spike_sends
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

grant select on spike_sends to authenticated;
