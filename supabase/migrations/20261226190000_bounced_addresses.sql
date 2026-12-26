set search_path = public, extensions;

-- A bounce has to outlive the sequence that found it: deleting a sequence
-- removes its messages, events and enrollments, the only other record of it.
create table public.bounced_addresses (
  email citext primary key,
  bounced_at timestamptz not null default now()
);

alter table public.bounced_addresses enable row level security;

create policy "Owner only" on public.bounced_addresses
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

revoke all on table public.bounced_addresses from anon, authenticated;
grant select on table public.bounced_addresses to authenticated;

-- Recorded when the bounce is written, so no delete path has to remember to.
create function public.record_bounced_enrollment()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  insert into public.bounced_addresses (email)
  select distinct lower(trim(to_email))
  from public.messages
  where enrollment_id = new.id
    and status = 'sent'
    and trim(coalesce(to_email, '')) <> ''
  on conflict (email) do nothing;
  return new;
end;
$$;

create trigger enrollments_record_bounce
  after insert or update of status on public.enrollments
  for each row
  when (new.status = 'bounced')
  execute function public.record_bounced_enrollment();

create function public.record_bounce_event()
returns trigger
language plpgsql
set search_path = public, extensions
as $$
begin
  insert into public.bounced_addresses (email)
  select lower(trim(to_email))
  from public.messages
  where id = new.message_id
    and trim(coalesce(to_email, '')) <> ''
  on conflict (email) do nothing;
  return new;
end;
$$;

create trigger events_record_bounce
  after insert on public.events
  for each row
  when (new.type = 'bounce')
  execute function public.record_bounce_event();

-- Bounces already on record.
insert into public.bounced_addresses (email)
select distinct lower(trim(m.to_email))
from public.messages m
left join public.enrollments e on e.id = m.enrollment_id
where trim(coalesce(m.to_email, '')) <> ''
  and (
    (m.status = 'sent' and e.status = 'bounced')
    or exists (
      select 1 from public.events v
      where v.message_id = m.id and v.type = 'bounce'
    )
  )
on conflict (email) do nothing;
