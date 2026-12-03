-- Reconcile rotation and atomic attempt counting.
--
-- The tick reconciles up to five rows stuck in `sending`. A persistently
-- transient error used to leave the same oldest rows selected every tick,
-- starving newer stuck rows. `last_reconcile_at` records when a row was last
-- examined; selection orders by it first (nulls first), so every visited row
-- moves to the back.
--
-- `record_reconcile_attempt` makes the attempt counter atomic (the old code
-- read then wrote, so overlapping ticks could under/over-count) and can record
-- a visit without counting it (p_count = false) for transient errors.
--
-- Additive column + index + one function; no table, RLS, or grant changes.

set search_path = public, extensions;

alter table public.messages add column last_reconcile_at timestamptz;

create index messages_reconcile_rotation_idx
  on public.messages (last_reconcile_at asc nulls first, claimed_at asc)
  where status = 'sending';

create or replace function public.record_reconcile_attempt(
  p_message_id uuid,
  p_count boolean
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare
  v_attempts integer;
begin
  update public.messages
  set reconcile_attempts = reconcile_attempts
        + (case when p_count then 1 else 0 end),
      last_reconcile_at = now()
  where id = p_message_id
  returning reconcile_attempts into v_attempts;

  return v_attempts;
end;
$function$;

revoke all on function public.record_reconcile_attempt(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.record_reconcile_attempt(uuid, boolean)
  to service_role;

comment on function public.record_reconcile_attempt(uuid, boolean) is
  'Atomically count one reconciliation visit (p_count) and stamp last_reconcile_at. Returns the new attempt count, or null when the message is gone. service_role only.';
