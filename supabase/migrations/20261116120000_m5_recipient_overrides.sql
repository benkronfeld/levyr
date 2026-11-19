-- M5 per-recipient message overrides: table, RLS, and grants.
--
-- Additive: one new owner-selectable table. No existing table, policy, or
-- grant changes. `authenticated` stays SELECT-only; writes go through the
-- service role.
--
-- The wizard's Preview stage can personalize one step for one selected lead.
-- A row here wins over the step's template and step-level override at send
-- time, keyed by (sequence, step position, lead) so it survives the wizard
-- re-saving every step on each pass through the Email content stage.
--
-- The claim function that reads this table is replaced in
-- 20261116140000_m5_recipient_override_claim.sql, which also keeps the
-- any-selected-day predicate from 20261116130000_allow_weekend_sends.sql.

set search_path = public, extensions;

create table public.sequence_step_overrides (
  sequence_id uuid not null references public.sequences(id) on delete cascade,
  step_position int not null check (step_position >= 0),
  lead_id uuid not null references public.leads(id) on delete cascade,
  -- Each field falls back to the step/template independently when null.
  subject text,
  body text,
  updated_at timestamptz not null default now(),
  primary key (sequence_id, step_position, lead_id),
  constraint sequence_step_overrides_has_content
    check (subject is not null or body is not null)
);

comment on table public.sequence_step_overrides is
  'Draft-only per-recipient subject/body overrides for one sequence step.';

alter table public.sequence_step_overrides enable row level security;
create policy "Owner only" on public.sequence_step_overrides
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

revoke all on table public.sequence_step_overrides from anon, authenticated;
grant select on table public.sequence_step_overrides to authenticated;
