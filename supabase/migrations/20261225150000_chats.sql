-- Saved Dashboard chats, listed in the Dashboard sidebar. One row per chat;
-- `turns` is the conversation as a JSON array of {role, content, actions?}.
-- Additive table: owner-only RLS, SELECT to `authenticated`, writes stay
-- service-role. No other table, RLS, policy, or grant changes.

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  turns jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chats_turns_is_array check (jsonb_typeof(turns) = 'array')
);

create index chats_updated_at_idx on public.chats (updated_at desc);

alter table public.chats enable row level security;
create policy "Owner only" on public.chats
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

revoke all on table public.chats from anon, authenticated;
grant select on table public.chats to authenticated;
