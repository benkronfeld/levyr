-- Keep a late-due message from slipping to the next day.
--
-- 20261201160000 made every message wait two minutes past its due time for
-- review. A message due in the final two minutes of the activity window could
-- therefore not be claimed before the window closed, and it waited for the
-- next allowed day. This replacement shortens the review to the time remaining
-- when the window is about to close: a due message is claimable in that final
-- stretch, so it still sends that day.
--
-- The normal two-minute wait is unchanged everywhere else, and retries are
-- still governed only by next_attempt_at (their scheduled_at is already past).
-- The return type is unchanged, so `create or replace` is enough.

set search_path = public, extensions;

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
      coalesce(o.subject, st.subject_override) as subject_override,
      coalesce(o.body, st.body_override) as body_override,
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
    left join sequence_step_overrides o
      on o.sequence_id = e.sequence_id
     and o.step_position = st.position
     and o.lead_id = e.lead_id
    where m.status = 'scheduled'
      -- The review window: a due message normally waits two minutes. In the
      -- final two minutes of the activity window, shorten the wait to the
      -- time remaining so the message can still send today.
      and (
        m.scheduled_at <= now() - interval '2 minutes'
        or (
          m.scheduled_at <= now()
          and s.window_end - (now() at time zone s.timezone)::time
              <= interval '2 minutes'
        )
      )
      and (m.next_attempt_at is null or m.next_attempt_at <= now())
      and (mb.next_send_not_before is null or mb.next_send_not_before <= now())
      -- Sequence timezone: any ISO weekday the sequence selected, plus window.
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
  'Atomically claim one due sequence message for the M4 tick. A message normally waits two minutes past its scheduled time so the owner can review it in the Engagement tab; in the final two minutes of the activity window the wait shortens to the time remaining so it can still send that day. Skips paused sequences and applies per-recipient overrides. service_role only.';
