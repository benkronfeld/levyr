-- Store of the public demo (M13): invite codes and spend counters, never text.
-- Run once in the SQL editor of the demo's OWN Supabase project. It is kept out
-- of supabase/migrations/ so it can never be pushed to production.

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  -- SHA-256 of the code, in hex. The code itself is never stored.
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  limit_usd numeric(12, 8) not null default 1 check (limit_usd >= 0),
  -- Settled costs plus the holds of calls not yet settled.
  spent_usd numeric(12, 8) not null default 0 check (spent_usd >= 0),
  expires_at timestamptz not null,
  disabled boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.charges (
  id uuid primary key default gen_random_uuid(),
  invite_id uuid not null references public.invites (id),
  reserved_usd numeric(12, 8) not null check (reserved_usd > 0),
  -- Null while held. A failed call stays null and keeps its hold.
  actual_usd numeric(12, 8) check (actual_usd >= 0),
  input_tokens integer,
  cached_input_tokens integer,
  output_tokens integer,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);

create index charges_invite_id_idx on public.charges (invite_id);

-- No policies: only the service role reaches these.
alter table public.invites enable row level security;
alter table public.charges enable row level security;
revoke all on public.invites, public.charges from anon, authenticated;

create function public.demo_reserve(
  p_invite uuid,
  p_amount numeric,
  p_global_cap numeric
) returns jsonb
language plpgsql
set search_path = ''
as $$
declare
  v_invite public.invites;
  v_total numeric;
  v_charge uuid;
begin
  if p_amount is null or p_amount <= 0 or p_global_cap is null then
    raise exception 'invalid reservation';
  end if;

  -- One reservation at a time, so concurrent requests cannot overshoot. Each
  -- statement below reads what the previous holder committed.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('levyr_demo_budget')
  );

  select * into v_invite from public.invites where id = p_invite for update;
  if not found or v_invite.disabled or v_invite.expires_at <= now() then
    return jsonb_build_object('status', 'invalid');
  end if;

  select coalesce(sum(spent_usd), 0) into v_total from public.invites;
  if v_invite.spent_usd + p_amount > v_invite.limit_usd
     or v_total + p_amount > p_global_cap then
    return jsonb_build_object('status', 'exhausted');
  end if;

  update public.invites
    set spent_usd = spent_usd + p_amount
    where id = p_invite;
  insert into public.charges (invite_id, reserved_usd)
    values (p_invite, p_amount)
    returning id into v_charge;

  return jsonb_build_object('status', 'ok', 'charge_id', v_charge);
end;
$$;

create function public.demo_settle(
  p_charge uuid,
  p_actual numeric,
  p_input_tokens integer,
  p_cached_input_tokens integer,
  p_output_tokens integer
) returns void
language plpgsql
set search_path = ''
as $$
declare
  v_invite uuid;
  v_reserved numeric;
begin
  if p_actual is null or p_actual < 0 then
    raise exception 'invalid cost';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('levyr_demo_budget')
  );

  -- Only a held charge can be settled, so a repeat changes nothing.
  update public.charges
    set actual_usd = p_actual,
        input_tokens = p_input_tokens,
        cached_input_tokens = p_cached_input_tokens,
        output_tokens = p_output_tokens,
        settled_at = now()
    where id = p_charge and actual_usd is null
    returning invite_id, reserved_usd into v_invite, v_reserved;
  if not found then
    return;
  end if;

  update public.invites
    set spent_usd = greatest(spent_usd - v_reserved + p_actual, 0)
    where id = v_invite;
end;
$$;

-- Null when the invite cannot be used. Remaining never exceeds what is left
-- under the global cap.
create function public.demo_credit(p_invite uuid, p_global_cap numeric)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'limit_usd', i.limit_usd,
    'spent_usd', i.spent_usd,
    'remaining_usd', greatest(
      least(
        i.limit_usd - i.spent_usd,
        p_global_cap - (select coalesce(sum(spent_usd), 0) from public.invites)
      ),
      0
    )
  )
  from public.invites i
  where i.id = p_invite and not i.disabled and i.expires_at > now();
$$;

revoke execute on function
  public.demo_reserve(uuid, numeric, numeric),
  public.demo_settle(uuid, numeric, integer, integer, integer),
  public.demo_credit(uuid, numeric)
  from public, anon, authenticated;
grant execute on function
  public.demo_reserve(uuid, numeric, numeric),
  public.demo_settle(uuid, numeric, integer, integer, integer),
  public.demo_credit(uuid, numeric)
  to service_role;
grant select, insert, update on public.invites, public.charges to service_role;
