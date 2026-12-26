-- Web search limits of the public demo. Run once, after schema.sql, in the SQL
-- editor of the demo's OWN Supabase project. Counts only, never text.

create table public.search_usage (
  invite_id uuid not null references public.invites (id),
  -- First day of the UTC month, matching how Tavily's free credits reset.
  month date not null,
  used integer not null default 0 check (used >= 0),
  primary key (invite_id, month)
);

alter table public.search_usage enable row level security;
revoke all on public.search_usage from anon, authenticated;

create function public.demo_take_search(
  p_invite uuid,
  p_visitor_cap integer,
  p_global_cap integer
) returns text
language plpgsql
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', now() at time zone 'utc')::date;
  v_used integer;
  v_total integer;
begin
  -- One at a time, so concurrent requests cannot overshoot.
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext('levyr_demo_search')
  );

  if not exists (
    select 1 from public.invites
    where id = p_invite and not disabled and expires_at > now()
  ) then
    return 'exhausted';
  end if;

  select coalesce(sum(used), 0),
         coalesce(sum(used) filter (where invite_id = p_invite), 0)
    into v_total, v_used
    from public.search_usage where month = v_month;

  if v_used >= p_visitor_cap or v_total >= p_global_cap then
    return 'exhausted';
  end if;

  insert into public.search_usage (invite_id, month, used)
    values (p_invite, v_month, 1)
    on conflict (invite_id, month)
    do update set used = public.search_usage.used + 1;
  return 'ok';
end;
$$;

revoke execute on function public.demo_take_search(uuid, integer, integer)
  from public, anon, authenticated;
grant execute on function public.demo_take_search(uuid, integer, integer)
  to service_role;
grant select, insert, update on public.search_usage to service_role;
