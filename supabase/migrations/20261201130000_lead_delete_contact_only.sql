-- Deleting a lead is blocked only once they have actually been emailed.
--
-- Until now `guard_lead_delete` refused a delete while the lead had an
-- enrollment in a non-completed sequence or appeared in a non-completed
-- sequence's `audience_lead_ids` at all — even a draft whose audience was never
-- launched, or an active sequence whose first email had not gone out. Such a
-- lead stayed in `leads`, kept its list memberships, and made re-adding the
-- same email fail with `duplicate_email`.
--
-- The rule is now: a lead is protected only while a non-completed sequence has
-- a message for them in `sending` or `sent`. Otherwise the delete wipes every
-- non-completed sequence's hold on them — their enrollment rows (cascading the
-- scheduled messages) and their id in `audience_lead_ids` — so a fresh add
-- starts over. Sequences that lose their last active enrollment are marked
-- completed, mirroring `markSequenceCompletedIfDone()`. Completed sequences are
-- untouched: the FK still clears `lead_id` and keeps their history and metrics.
--
-- Message rows are locked before the status check so a concurrent tick cannot
-- turn a scheduled row into `sending` between the check and the delete.

create or replace function public.guard_lead_delete()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
declare
  v_sequence_ids uuid[];
begin
  -- Wait out any claim in flight, then re-check what it produced.
  perform 1
    from public.messages m
    join public.enrollments e on e.id = m.enrollment_id
    join public.sequences s on s.id = e.sequence_id
   where e.lead_id = old.id
     and s.status <> 'completed'
   for update of m;

  if exists (
    select 1
      from public.messages m
      join public.enrollments e on e.id = m.enrollment_id
      join public.sequences s on s.id = e.sequence_id
     where e.lead_id = old.id
       and s.status <> 'completed'
       and m.status in ('sending', 'sent')
  ) then
    raise exception 'lead_in_enrollments' using errcode = 'P0001';
  end if;

  with removed as (
    delete from public.enrollments e
     using public.sequences s
     where e.sequence_id = s.id
       and e.lead_id = old.id
       and s.status <> 'completed'
    returning e.sequence_id
  )
  select coalesce(array_agg(distinct r.sequence_id), '{}'::uuid[])
    into v_sequence_ids
    from removed r;

  update public.sequences s
     set audience_lead_ids = array_remove(s.audience_lead_ids, old.id)
   where s.status <> 'completed'
     and old.id = any (s.audience_lead_ids);

  update public.sequences s
     set status = 'completed',
         paused_at = null
   where s.id = any (v_sequence_ids)
     and s.status = 'active'
     and not exists (
       select 1
         from public.enrollments e
        where e.sequence_id = s.id
          and e.status = 'active'
     );

  return old;
end;
$function$;

revoke all on function public.guard_lead_delete()
  from public, anon, authenticated;

comment on function public.guard_lead_delete() is
  'BEFORE DELETE on leads: refuses only once a non-completed sequence has a sending/sent message for the lead; otherwise removes uncontacted enrollments and audience ids.';
