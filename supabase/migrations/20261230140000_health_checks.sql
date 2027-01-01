-- M21: the two-day health checks.
--
-- Additive: one results table and one read-only function. The won.dev budget
-- column the checks read comes from 20261230130000_wondev_budget.sql.

set search_path = public, extensions;

-- One run is inserted in a single statement, so a run id is always complete.
create table public.health_check_results (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  trigger text not null,
  target text not null,
  check_key text not null,
  status text not null,
  detail text,
  checked_at timestamptz not null default now(),
  constraint health_check_results_trigger_valid
    check (trigger in ('scheduled', 'manual')),
  constraint health_check_results_target_valid check (target in ('app', 'demo')),
  constraint health_check_results_key_valid
    check (check_key ~ '^[a-z0-9_]{1,40}$'),
  constraint health_check_results_status_valid
    check (status in ('pass', 'warn', 'fail')),
  constraint health_check_results_detail_length
    check (detail is null or char_length(detail) <= 300),
  constraint health_check_results_once unique (run_id, target, check_key)
);

create index health_check_results_recent_idx
  on public.health_check_results (checked_at desc);
create index health_check_results_trigger_idx
  on public.health_check_results (trigger, checked_at desc);

alter table public.health_check_results enable row level security;
create policy "Owner only" on public.health_check_results
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());
revoke all on table public.health_check_results from anon, authenticated;
grant select on table public.health_check_results to authenticated;

-- What the catalog says, for the migration, RLS and grant checks.
create function public.health_schema_facts()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'migrations', coalesce((
      select jsonb_agg(m.version order by m.version)
      from supabase_migrations.schema_migrations m
    ), '[]'::jsonb),
    'tables_without_rls', coalesce((
      select jsonb_agg(c.relname order by c.relname)
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relkind in ('r', 'p')
        and not c.relrowsecurity
    ), '[]'::jsonb),
    'write_grants', coalesce((
      select jsonb_agg(distinct g.grantee || ':' || g.table_name)
      from information_schema.role_table_grants g
      where g.table_schema = 'public'
        and g.grantee in ('anon', 'authenticated')
        and g.privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.health_schema_facts()
  from public, anon, authenticated;
grant execute on function public.health_schema_facts() to service_role;
