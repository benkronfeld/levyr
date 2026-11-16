-- M5 sequences UI foundation.
--
-- Additive only: three sequence columns, five supporting indexes, a replaced
-- claim function (one new pause predicate), and two service-role-only RPCs
-- (step replacement and launch). No table, RLS policy, or existing grant
-- changes. The `authenticated` SELECT-only posture is unchanged.
--
-- Source of truth: gatherer-project-spec.md sections 1.5, 1.6, 2.3, and 2.4;
-- the M5 plan's Phase 1 migration.

set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

-- Pause is a sequence-level switch. `paused_at` is set/cleared by the
-- pause/resume endpoints; the claim below refuses a sequence while it is set.
alter table sequences
  add column paused_at timestamptz,
  -- Persists the wizard's per-list and per-lead draft selection. Launch still
  -- sends an explicit lead-id snapshot; these columns only remember the draft.
  add column audience_list_ids uuid[] not null default '{}',
  add column audience_lead_ids uuid[] not null default '{}';

-- ---------------------------------------------------------------------------
-- Indexes for the list/detail metrics and audience queries
-- ---------------------------------------------------------------------------

create index enrollments_sequence_id_idx
  on enrollments (sequence_id);
create index enrollments_lead_id_idx
  on enrollments (lead_id);
create index messages_sent_at_idx
  on messages (sent_at desc);
create index messages_enrollment_sent_idx
  on messages (enrollment_id, sent_at desc) where status = 'sent';
create index events_enrollment_reply_idx
  on events (enrollment_id) where type = 'reply';

-- ---------------------------------------------------------------------------
-- Claim one due message (M4 body verbatim + paused_at predicate)
--
-- The only change from 20261115190000_m4_sending_engine.sql is
-- `and s.paused_at is null` on the sequences join: a paused sequence is
-- invisible to the claim, so its scheduled rows wait until resume. Every other
-- rule, timezone split, lock, attempt increment, and gap update is unchanged.
-- ---------------------------------------------------------------------------

create or replace function public.claim_due_message()
returns table (
  message_id uuid,
  enrollment_id uuid,
  sequence_id uuid,
  step_id uuid,
  step_position int,
  days_after_previous int,
  mailbox_id uuid,
  mailbox_address text,
  lead_email text,
  lead_full_name text,
  lead_company text,
  lead_job_title text,
  template_subject text,
  template_body text,
  subject_override text,
  body_override text,
  include_optout boolean,
  sequence_timezone text,
  window_days int[],
  window_start time,
  window_end time,
  tracking_token text,
  rfc822_message_id text,
  attempts int,
  claimed_at timestamptz
)
language sql
security definer
set search_path = public, extensions, pg_temp
as $function$
  with candidate as (
    select
      m.id as message_id,
      m.enrollment_id,
      e.sequence_id,
      m.step_id,
      st.position as step_position,
      st.days_after_previous,
      mb.id as mailbox_id,
      mb.address as mailbox_address,
      l.email::text as lead_email,
      l.full_name as lead_full_name,
      l.company as lead_company,
      l.job_title as lead_job_title,
      t.subject as template_subject,
      t.body as template_body,
      st.subject_override,
      st.body_override,
      s.include_optout,
      s.timezone as sequence_timezone,
      s.window_days,
      s.window_start,
      s.window_end,
      m.tracking_token,
      coalesce(
        m.rfc822_message_id,
        '<' || gen_random_uuid()::text || '@' ||
          coalesce(nullif(split_part(mb.address, '@', 2), ''), 'gatherer.local') || '>'
      ) as next_rfc822_message_id,
      ss.min_gap_seconds,
      ss.max_gap_seconds
    from messages m
    join enrollments e
      on e.id = m.enrollment_id
     and e.status = 'active'
    join sequences s
      on s.id = e.sequence_id
     and s.status = 'active'
     and s.paused_at is null
    join mailboxes mb
      on mb.id = coalesce(m.mailbox_id, s.mailbox_id)
     and mb.status = 'active'
    join sequence_steps st
      on st.id = m.step_id
    join leads l
      on l.id = e.lead_id
    join settings ss
      on ss.id = 1
    left join templates t
      on t.id = st.template_id
    where m.status = 'scheduled'
      and m.scheduled_at <= now()
      and (m.next_attempt_at is null or m.next_attempt_at <= now())
      and (mb.next_send_not_before is null or mb.next_send_not_before <= now())
      -- Sequence timezone: ISO weekday (and only Monday-Friday) plus window.
      and extract(isodow from (now() at time zone s.timezone))::int
          between 1 and 5
      and extract(isodow from (now() at time zone s.timezone))::int
          = any (s.window_days)
      and (now() at time zone s.timezone)::time >= s.window_start
      and (now() at time zone s.timezone)::time < s.window_end
      -- Settings timezone: per-mailbox daily cap over that mailbox's sends.
      and (
        select count(*)
        from messages sm
        where sm.mailbox_id = mb.id
          and sm.status = 'sent'
          and (sm.sent_at at time zone ss.timezone)::date
              = (now() at time zone ss.timezone)::date
      ) < mb.daily_cap
    order by m.scheduled_at, m.id
    limit 1
    for update of m, mb skip locked
  ),
  updated as (
    update messages m
    set status = 'sending',
        attempts = m.attempts + 1,
        claimed_at = now(),
        mailbox_id = c.mailbox_id,
        rfc822_message_id = c.next_rfc822_message_id
    from candidate c
    where m.id = c.message_id
    returning m.id, m.attempts, m.claimed_at, m.rfc822_message_id
  ),
  gap as (
    update mailboxes mb
    set next_send_not_before = now() + make_interval(
      secs => c.min_gap_seconds
        + floor(random() * (c.max_gap_seconds - c.min_gap_seconds + 1))::int
    )
    from candidate c
    where mb.id = c.mailbox_id
    returning mb.id
  )
  select
    c.message_id,
    c.enrollment_id,
    c.sequence_id,
    c.step_id,
    c.step_position,
    c.days_after_previous,
    c.mailbox_id,
    c.mailbox_address,
    c.lead_email,
    c.lead_full_name,
    c.lead_company,
    c.lead_job_title,
    c.template_subject,
    c.template_body,
    c.subject_override,
    c.body_override,
    c.include_optout,
    c.sequence_timezone,
    c.window_days,
    c.window_start,
    c.window_end,
    c.tracking_token,
    u.rfc822_message_id,
    u.attempts,
    u.claimed_at
  from candidate c
  join updated u on u.id = c.message_id;
$function$;

revoke all on function public.claim_due_message()
  from public, anon, authenticated;
grant execute on function public.claim_due_message() to service_role;

comment on function public.claim_due_message() is
  'Atomically claim one due sequence message for the M4 tick. Skips paused sequences. service_role only.';

-- ---------------------------------------------------------------------------
-- Replace every step of a draft sequence
--
-- Locks the sequence row, requires draft status, validates the payload
-- (positions 0..n-1 in array order, integer non-negative waits, a zero-day
-- opener, and a template id or both overrides), verifies every referenced
-- template exists, then deletes and inserts in the same transaction (the
-- function call is one transaction).
-- ---------------------------------------------------------------------------

create or replace function public.replace_sequence_steps(
  p_sequence_id uuid,
  p_steps jsonb
)
returns int
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_status public.sequence_status;
  v_count int;
  v_step jsonb;
  v_index int := 0;
  v_position_text text;
  v_days_text text;
  v_position int;
  v_days int;
  v_template_text text;
  v_template_id uuid;
  v_subject text;
  v_body text;
begin
  select s.status
    into v_status
    from public.sequences s
   where s.id = p_sequence_id
   for update;

  if not found then
    raise exception 'sequence_not_found' using errcode = 'P0002';
  end if;

  if v_status <> 'draft' then
    raise exception 'sequence_not_draft' using errcode = 'P0001';
  end if;

  if p_steps is null or jsonb_typeof(p_steps) <> 'array' then
    raise exception 'invalid_steps' using errcode = '22023';
  end if;

  v_count := jsonb_array_length(p_steps);
  if v_count = 0 then
    raise exception 'invalid_steps' using errcode = '22023';
  end if;

  for v_step in
    select elem from jsonb_array_elements(p_steps) as t(elem)
  loop
    if jsonb_typeof(v_step) <> 'object' then
      raise exception 'invalid_steps' using errcode = '22023';
    end if;

    v_position_text := v_step ->> 'position';
    v_days_text := v_step ->> 'days_after_previous';

    if v_position_text is null or v_position_text !~ '^[0-9]+$' then
      raise exception 'invalid_steps' using errcode = '22023';
    end if;
    if v_days_text is null or v_days_text !~ '^[0-9]+$' then
      raise exception 'invalid_steps' using errcode = '22023';
    end if;

    v_position := v_position_text::int;
    v_days := v_days_text::int;

    -- Positions are exactly 0..n-1 in array order.
    if v_position <> v_index then
      raise exception 'invalid_steps' using errcode = '22023';
    end if;
    if v_index = 0 and v_days <> 0 then
      raise exception 'invalid_steps' using errcode = '22023';
    end if;

    v_template_text := nullif(trim(v_step ->> 'template_id'), '');
    v_subject := nullif(trim(v_step ->> 'subject_override'), '');
    v_body := nullif(trim(v_step ->> 'body_override'), '');

    if v_template_text is null then
      -- Custom step: both overrides must be present.
      if v_subject is null or v_body is null then
        raise exception 'invalid_steps' using errcode = '22023';
      end if;
    else
      -- Template step: the id must be a UUID that still exists.
      if v_template_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'invalid_steps' using errcode = '22023';
      end if;
      v_template_id := v_template_text::uuid;
      if not exists (
        select 1 from public.templates t where t.id = v_template_id
      ) then
        raise exception 'template_not_found' using errcode = 'P0002';
      end if;
    end if;

    v_index := v_index + 1;
  end loop;

  delete from public.sequence_steps st where st.sequence_id = p_sequence_id;

  insert into public.sequence_steps
    (sequence_id, position, template_id, subject_override, body_override, days_after_previous)
  select
    p_sequence_id,
    (step ->> 'position')::int,
    nullif(trim(step ->> 'template_id'), '')::uuid,
    nullif(trim(step ->> 'subject_override'), ''),
    nullif(trim(step ->> 'body_override'), ''),
    (step ->> 'days_after_previous')::int
  from jsonb_array_elements(p_steps) as t(step);

  return v_count;
end;
$function$;

revoke all on function public.replace_sequence_steps(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.replace_sequence_steps(uuid, jsonb)
  to service_role;

comment on function public.replace_sequence_steps(uuid, jsonb) is
  'Replace all steps of a draft sequence in one transaction. service_role only.';

-- ---------------------------------------------------------------------------
-- Launch a draft sequence
--
-- Atomic: one transaction locks the sequence, validates its mailbox and
-- step 0, enrolls only leads without an active enrollment, creates exactly one
-- step-0 message per newly active enrollment, and flips the sequence to active.
-- `blocked_lead_ids` are the requested leads that have no active enrollment in
-- this sequence afterward (already active elsewhere or raced in).
-- ---------------------------------------------------------------------------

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

  -- Enroll only leads without an active enrollment. `not exists` avoids the
  -- common case; the partial unique index guards a concurrent launch.
  with inserted as (
    insert into public.enrollments (sequence_id, lead_id, status, current_step)
    select p_sequence_id, t.lead_id, 'active', 0
      from unnest(v_lead_ids) as t(lead_id)
     where not exists (
       select 1
         from public.enrollments e
        where e.lead_id = t.lead_id
          and e.status = 'active'
     )
    on conflict (lead_id) where status = 'active' do nothing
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
  'Enroll an explicit lead snapshot, create one step-0 message per new enrollment, and activate the sequence atomically. service_role only.';
