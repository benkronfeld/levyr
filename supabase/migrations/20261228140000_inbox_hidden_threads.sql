-- Deleting a conversation from the Inbox.
--
-- "Delete" only hides the thread: Gmail, the reply event, and sequence status
-- are untouched, so a contact who replied is still never emailed again. A reply
-- newer than `hidden_at` brings the conversation back.
--
-- Additive nullable column; RLS and grants are unchanged.

set search_path = public, extensions;

alter table public.inbox_reads add column hidden_at timestamptz;

comment on column public.inbox_reads.hidden_at is
  'When the owner deleted the thread from the Inbox; newer replies show it again.';
