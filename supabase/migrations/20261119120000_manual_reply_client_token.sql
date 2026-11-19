-- Idempotency key for Inbox replies. The browser generates one token per draft
-- and reuses it across retries; the unique index lets a repeated POST return
-- the existing result instead of sending the reply twice.
alter table public.manual_replies
  add column if not exists client_token uuid;

create unique index if not exists manual_replies_client_token_key
  on public.manual_replies (client_token)
  where client_token is not null;

comment on column public.manual_replies.client_token is
  'Browser-generated idempotency key for one Inbox reply draft.';
