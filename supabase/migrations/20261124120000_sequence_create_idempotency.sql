-- Idempotent draft creation.
--
-- The wizard sends one `client_token` with every create attempt. A retry after
-- a lost response hits the partial unique index and the repository returns the
-- draft the first attempt committed, instead of leaving a second empty draft.
-- Additive only: one nullable column and one partial unique index. No table,
-- RLS, policy, or grant changes; `authenticated` stays SELECT-only and writes
-- stay service-role.

alter table public.sequences
  add column if not exists client_token uuid;

create unique index if not exists sequences_client_token_key
  on public.sequences (client_token)
  where client_token is not null;

comment on column public.sequences.client_token is
  'Browser idempotency key for draft creation; NULL on rows created before the column.';
