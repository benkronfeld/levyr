-- Reliability and observability (M17).
--
-- Three additive tables: job heartbeats, deduplicated operational errors and a
-- recovery audit trail. No column holds email content, recipient addresses,
-- tokens or raw error messages. Owner-only RLS, SELECT to `authenticated`,
-- writes stay service-role. No existing table, policy or grant changes.

set search_path = public, extensions;

create table public.cron_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null,
  started_at timestamptz not null default now(),
  -- Null while running; a row that stays null is a hung or killed run.
  finished_at timestamptz,
  outcome text,
  counters jsonb not null default '{}'::jsonb,
  error_code text,
  constraint cron_runs_job_valid check (job in ('tick', 'poll')),
  constraint cron_runs_outcome_valid
    check (outcome is null or outcome in ('ok', 'error')),
  constraint cron_runs_error_code_valid
    check (error_code is null or char_length(error_code) <= 80)
);

create index cron_runs_job_started_idx
  on public.cron_runs (job, started_at desc);

create table public.app_errors (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  scope text not null,
  code text not null,
  message text not null,
  context jsonb not null default '{}'::jsonb,
  occurrences integer not null default 1,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  resolved_at timestamptz,
  acknowledged_at timestamptz,
  alerted_at timestamptz,
  constraint app_errors_dedupe_key_length
    check (char_length(dedupe_key) between 1 and 200),
  constraint app_errors_scope_valid check (scope ~ '^[a-z_]{1,40}$'),
  constraint app_errors_code_length check (char_length(code) between 1 and 80),
  constraint app_errors_message_length
    check (char_length(message) between 1 and 300)
);

create index app_errors_unresolved_idx
  on public.app_errors (last_seen_at desc) where resolved_at is null;

create table public.recovery_actions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  action text not null,
  target_id uuid,
  outcome text not null,
  detail text not null,
  constraint recovery_actions_action_valid check (action ~ '^[a-z_]{1,40}$'),
  constraint recovery_actions_outcome_valid
    check (outcome in ('done', 'refused', 'error')),
  constraint recovery_actions_detail_length check (char_length(detail) <= 300)
);

create index recovery_actions_created_idx
  on public.recovery_actions (created_at desc);

do $$
declare
  t text;
begin
  foreach t in array array['cron_runs', 'app_errors', 'recovery_actions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "Owner only" on public.%I for all to authenticated '
      'using (public.is_owner()) with check (public.is_owner())', t);
    execute format(
      'revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
  end loop;
end
$$;

-- Counts a repeat instead of adding a row. A resolved error that happens again
-- reopens and can alert again.
create function public.record_app_error(
  p_dedupe_key text,
  p_scope text,
  p_code text,
  p_message text,
  p_context jsonb
)
returns void
language sql
set search_path = public, extensions
as $$
  insert into public.app_errors as e (dedupe_key, scope, code, message, context)
  values (p_dedupe_key, p_scope, p_code, p_message, p_context)
  on conflict (dedupe_key) do update set
    occurrences = e.occurrences + 1,
    last_seen_at = now(),
    message = excluded.message,
    context = excluded.context,
    resolved_at = null,
    acknowledged_at =
      case when e.resolved_at is null then e.acknowledged_at end,
    alerted_at = case when e.resolved_at is null then e.alerted_at end;
$$;

revoke all on function public.record_app_error(text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_app_error(text, text, text, text, jsonb)
  to service_role;
