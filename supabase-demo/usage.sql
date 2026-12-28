-- What each visitor's requests cost, per provider. Run once, after schema.sql
-- and search-credits.sql, in the SQL editor of the demo's OWN Supabase project.
-- Counts and amounts only, never text.

create table public.provider_usage (
  invite_id uuid not null references public.invites (id),
  provider text not null check (provider in ('deepseek', 'tavily', 'wondev')),
  calls integer not null default 0 check (calls >= 0),
  ok_calls integer not null default 0 check (ok_calls >= 0),
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  credits integer not null default 0 check (credits >= 0),
  basic_searches integer not null default 0 check (basic_searches >= 0),
  cost_usd numeric(12, 8) not null default 0 check (cost_usd >= 0),
  primary key (invite_id, provider)
);

alter table public.provider_usage enable row level security;
revoke all on public.provider_usage from anon, authenticated;

-- A hold may now be replaced by zero or more costs, one per provider.
drop function public.demo_settle(uuid, numeric, integer, integer, integer);

create function public.demo_settle_usage(p_charge uuid, p_rows jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_invite uuid;
  v_reserved numeric;
  v_actual numeric;
begin
  select coalesce(sum(r.cost_usd), 0) into v_actual
    from jsonb_to_recordset(p_rows) as r(cost_usd numeric);
  if v_actual < 0 then
    raise exception 'invalid cost';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('levyr_demo_budget')
  );

  -- Only a held charge can be settled, so a repeat changes nothing.
  update public.charges
    set actual_usd = v_actual, settled_at = now()
    where id = p_charge and actual_usd is null
    returning invite_id, reserved_usd into v_invite, v_reserved;
  if not found then
    return;
  end if;

  update public.invites
    set spent_usd = greatest(spent_usd - v_reserved + v_actual, 0)
    where id = v_invite;

  insert into public.provider_usage as u (
    invite_id, provider, calls, ok_calls, input_tokens, output_tokens,
    credits, basic_searches, cost_usd
  )
  select v_invite, r.provider, r.calls, r.ok_calls, r.input_tokens,
         r.output_tokens, r.credits, r.basic_searches, r.cost_usd
    from jsonb_to_recordset(p_rows) as r(
      provider text, calls integer, ok_calls integer, input_tokens bigint,
      output_tokens bigint, credits integer, basic_searches integer,
      cost_usd numeric
    )
  on conflict (invite_id, provider) do update set
    calls = u.calls + excluded.calls,
    ok_calls = u.ok_calls + excluded.ok_calls,
    input_tokens = u.input_tokens + excluded.input_tokens,
    output_tokens = u.output_tokens + excluded.output_tokens,
    credits = u.credits + excluded.credits,
    basic_searches = u.basic_searches + excluded.basic_searches,
    cost_usd = u.cost_usd + excluded.cost_usd;
end;
$$;

revoke execute on function public.demo_settle_usage(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.demo_settle_usage(uuid, jsonb) to service_role;
grant select, insert, update on public.provider_usage to service_role;
