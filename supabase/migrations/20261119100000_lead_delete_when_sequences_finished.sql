-- Deleting a lead no longer depends on whether it was ever enrolled.
--
-- `enrollments.lead_id` was NOT NULL with the default NO ACTION, so any
-- enrollment — even one in a sequence that finished — made the lead
-- undeletable. The link is now nullable and cleared on delete, which keeps the
-- finished sequence's history: its enrollments, messages, and events all
-- survive, so its sent/reply/open metrics do not change when a contact goes.
--
-- A draft or active sequence still owns its audience. The BEFORE DELETE guard
-- below refuses the delete while the lead has an enrollment in a sequence that
-- is not `completed`, or is still part of a draft/active sequence's saved
-- audience snapshot (`sequences.audience_lead_ids` — otherwise launch would
-- fail with `invalid_audience` for an id the wizard cannot deselect).
-- Completed sequences never block. The guard raises `lead_in_enrollments`,
-- which `deleteLead` maps to the existing 409 response.
--
-- Column loosening + constraint replacement + one trigger only. No table, RLS,
-- policy, or grant changes.

alter table public.enrollments
  alter column lead_id drop not null;

alter table public.enrollments
  drop constraint if exists enrollments_lead_id_fkey;

alter table public.enrollments
  add constraint enrollments_lead_id_fkey
  foreign key (lead_id) references public.leads(id) on delete set null;

comment on column public.enrollments.lead_id is
  'Null once the lead is deleted; a completed sequence keeps its history.';

create or replace function public.guard_lead_delete()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $function$
begin
  if exists (
    select 1
      from public.enrollments e
      join public.sequences s on s.id = e.sequence_id
     where e.lead_id = old.id
       and s.status <> 'completed'
  ) or exists (
    select 1
      from public.sequences s
     where s.status <> 'completed'
       and old.id = any (s.audience_lead_ids)
  ) then
    raise exception 'lead_in_enrollments' using errcode = 'P0001';
  end if;

  return old;
end;
$function$;

revoke all on function public.guard_lead_delete()
  from public, anon, authenticated;

drop trigger if exists guard_lead_delete on public.leads;
create trigger guard_lead_delete
  before delete on public.leads
  for each row execute function public.guard_lead_delete();
