-- M18: Levyr as an OAuth-protected MCP server for Claude and ChatGPT.
--
-- Additive: four tables, three more `api_usage` providers and a nullable
-- `api_usage.tool`. Writes stay service-role. The three tables that hold
-- credentials grant `authenticated` nothing at all.

set search_path = public, extensions;

create table public.mcp_clients (
  id uuid primary key default gen_random_uuid(),
  client_id text not null unique,
  name text,
  redirect_uris text[] not null,
  created_at timestamptz not null default now(),
  constraint mcp_clients_name_valid
    check (name is null or char_length(name) between 1 and 200),
  constraint mcp_clients_redirects_valid
    check (cardinality(redirect_uris) between 1 and 10)
);

-- A consent request and then its one-time code.
create table public.mcp_authorizations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.mcp_clients(id) on delete cascade,
  provider text not null,
  redirect_uri text not null,
  state text,
  code_challenge text not null,
  scopes text[] not null,
  resource text not null,
  -- Null until the owner allows it.
  code_hash text unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  constraint mcp_authorizations_provider_valid
    check (provider in ('claude', 'chatgpt'))
);

create table public.mcp_grants (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.mcp_clients(id) on delete cascade,
  provider text not null,
  access_token_hash text not null unique,
  refresh_token_hash text unique,
  -- The rotated-out refresh token: seeing it again means it leaked.
  previous_refresh_hash text,
  scopes text[] not null,
  resource text not null,
  expires_at timestamptz not null,
  refresh_expires_at timestamptz not null,
  last_used_at timestamptz,
  -- Starts the reply lock.
  replies_read_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint mcp_grants_provider_valid check (provider in ('claude', 'chatgpt'))
);

create index mcp_grants_provider_idx on public.mcp_grants (provider);
create index mcp_grants_previous_refresh_idx
  on public.mcp_grants (previous_refresh_hash);

create table public.agent_activity (
  id uuid primary key default gen_random_uuid(),
  grant_id uuid references public.mcp_grants(id) on delete set null,
  provider text not null,
  tool text not null,
  outcome text not null,
  -- Short safe text about a change made; never message content.
  summary text,
  occurred_at timestamptz not null default now(),
  constraint agent_activity_provider_valid
    check (provider in ('claude', 'chatgpt')),
  constraint agent_activity_tool_valid check (tool ~ '^[a-z_]{1,40}$'),
  constraint agent_activity_outcome_valid
    check (outcome in ('ok', 'refused', 'error')),
  constraint agent_activity_summary_valid
    check (summary is null or char_length(summary) <= 500)
);

create index agent_activity_recent_idx
  on public.agent_activity (provider, occurred_at desc);

alter table public.mcp_clients enable row level security;
create policy "Owner only" on public.mcp_clients
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());
revoke all on table public.mcp_clients from anon, authenticated;
grant select on table public.mcp_clients to authenticated;

alter table public.mcp_authorizations enable row level security;
create policy "Owner only" on public.mcp_authorizations
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());
revoke all on table public.mcp_authorizations from anon, authenticated;

alter table public.mcp_grants enable row level security;
create policy "Owner only" on public.mcp_grants
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());
revoke all on table public.mcp_grants from anon, authenticated;

alter table public.agent_activity enable row level security;
create policy "Owner only" on public.agent_activity
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());
revoke all on table public.agent_activity from anon, authenticated;
grant select on table public.agent_activity to authenticated;

alter table public.api_usage
  add column tool text,
  add constraint api_usage_tool_valid
    check (tool is null or tool ~ '^[a-z_]{1,40}$');

alter table public.api_usage drop constraint api_usage_provider_valid;
alter table public.api_usage
  add constraint api_usage_provider_valid check (
    provider in (
      'deepseek', 'tavily', 'wondev', 'generect', 'hunter',
      'claude_mcp', 'chatgpt_mcp', 'chatgpt_plan'
    )
  );
