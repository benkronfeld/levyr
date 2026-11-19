-- Allow a contact to be in more than one active sequence.
--
-- Ben asked to be able to email contacts who are already in an active sequence,
-- after a confirmation warning. Launch therefore enrolls the explicit snapshot
-- even when the lead is active in another sequence; only a duplicate active
-- enrollment in the same sequence is prevented. `enrollments_lead_id_idx`
-- (20261116090000_m5_sequences.sql) still covers the lead lookups, so the
-- partial unique index is dropped rather than replaced.
--
-- Consequence, by Ben's choice: a reply stops only the enrollment whose thread
-- it answered; the other sequence keeps sending. Unsubscribe and bounce add
-- global suppression, which preflight re-checks before every send, so those
-- still stop every sequence for that address.

drop index if exists public.one_active_enrollment_per_lead;

create or replace function public.launch_sequence(
  p_sequence_id uuid,
  p_lead_ids uuid[],
  p_scheduled_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_sequence public.sequences%rowtype;
  v_mailbox_status public.mailbox_status;
  v_step0 uuid;
  v_lead_ids uuid[];
  v_requested int;
  v_enrolled uuid[];
  v_blocked uuid[];
  v_messages int;
  v_scheduled_at timestamptz;
begin
  select *
    into v_sequence
    from public.sequences s
   where s.id = p_sequence_id
   for update;

  if not found then
    raise exception 'sequence_not_found' using errcode = 'P0002';
  end if;

  if v_sequence.status <> 'draft' then
    raise exception 'sequence_not_draft' using errcode = 'P0001';
  end if;

  if v_sequence.mailbox_id is null then
    raise exception 'sequence_no_mailbox' using errcode = '22023';
  end if;

  select mb.status
    into v_mailbox_status
    from public.mailboxes mb
   where mb.id = v_sequence.mailbox_id;

  if not found or v_mailbox_status <> 'active' then
    raise exception 'mailbox_not_active' using errcode = '22023';
  end if;

  select st.id
    into v_step0
    from public.sequence_steps st
   where st.sequence_id = p_sequence_id
     and st.position = 0;

  if v_step0 is null then
    raise exception 'sequence_no_steps' using errcode = '22023';
  end if;

  if p_lead_ids is null then
    raise exception 'invalid_audience' using errcode = '22023';
  end if;

  v_lead_ids := array(
    select distinct t.lead_id
      from unnest(p_lead_ids) as t(lead_id)
  );
  v_requested := coalesce(array_length(v_lead_ids, 1), 0);

  if v_requested = 0 then
    raise exception 'invalid_audience' using errcode = '22023';
  end if;

  if exists (
    select 1
      from unnest(v_lead_ids) as t(lead_id)
     where not exists (
       select 1 from public.leads l where l.id = t.lead_id
     )
  ) then
    raise exception 'invalid_audience' using errcode = '22023';
  end if;

  v_scheduled_at := coalesce(p_scheduled_at, now());

  -- Enroll the requested snapshot. A lead already active in another sequence
  -- is enrolled too (the warning is confirmed by the owner before the route
  -- reaches this point); only a duplicate enrollment in THIS sequence is
  -- skipped, which keeps a repeated call idempotent.
  with inserted as (
    insert into public.enrollments (sequence_id, lead_id, status, current_step)
    select p_sequence_id, t.lead_id, 'active', 0
      from unnest(v_lead_ids) as t(lead_id)
     where not exists (
       select 1
         from public.enrollments e
        where e.sequence_id = p_sequence_id
          and e.lead_id = t.lead_id
          and e.status = 'active'
     )
    returning lead_id
  )
  select coalesce(array_agg(i.lead_id), '{}'::uuid[])
    into v_enrolled
    from inserted i;

  -- Exactly one step-0 message per newly active enrollment. The M4 unique
  -- index on (enrollment_id, step_id) makes a repeat insert a no-op.
  with created as (
    insert into public.messages
      (enrollment_id, step_id, mailbox_id, to_email, scheduled_at, status)
    select
      e.id,
      v_step0,
      v_sequence.mailbox_id,
      l.email,
      v_scheduled_at,
      'scheduled'
      from public.enrollments e
      join public.leads l on l.id = e.lead_id
     where e.sequence_id = p_sequence_id
       and e.status = 'active'
       and e.lead_id = any (v_enrolled)
       and not exists (
         select 1
           from public.messages m
          where m.enrollment_id = e.id
            and m.step_id = v_step0
       )
    returning id
  )
  select count(*) into v_messages from created;

  update public.sequences
     set status = 'active',
         launched_at = now(),
         paused_at = null
   where id = p_sequence_id;

  select coalesce(array_agg(t.lead_id), '{}'::uuid[])
    into v_blocked
    from unnest(v_lead_ids) as t(lead_id)
   where not exists (
     select 1
       from public.enrollments e
      where e.sequence_id = p_sequence_id
        and e.lead_id = t.lead_id
        and e.status = 'active'
   );

  return jsonb_build_object(
    'enrolled_lead_ids', to_jsonb(v_enrolled),
    'blocked_lead_ids', to_jsonb(v_blocked),
    'messages_created', v_messages
  );
end;
$function$;

revoke all on function public.launch_sequence(uuid, uuid[], timestamptz)
  from public, anon, authenticated;
grant execute on function public.launch_sequence(uuid, uuid[], timestamptz)
  to service_role;

comment on function public.launch_sequence(uuid, uuid[], timestamptz) is
  'Enroll an explicit lead snapshot (including leads active in other sequences), create one step-0 message per new enrollment, and activate the sequence atomically. service_role only.';
