-- Unread tracking for the Inbox.
--
-- `events` records inbound replies but nothing records whether the owner has
-- seen them. This table stores, per Gmail thread, the moment the owner last
-- opened the conversation in the Inbox; a reply whose `occurred_at` is later
-- than `read_at` is unread. The Inbox nav badge counts those replies.
--
-- Additive table (owner-only RLS, SELECT to `authenticated`, writes stay
-- service-role). No other table, RLS, policy, or grant changes.

set search_path = public, extensions;

create table public.inbox_reads (
  thread_id text primary key,
  read_at timestamptz not null default now(),
  constraint inbox_reads_thread_id_not_blank check (btrim(thread_id) <> '')
);

comment on table public.inbox_reads is
  'When the owner last opened each Inbox thread; replies newer than read_at are unread.';

alter table public.inbox_reads enable row level security;
create policy "Owner only" on public.inbox_reads
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

revoke all on table public.inbox_reads from anon, authenticated;
grant select on table public.inbox_reads to authenticated;
