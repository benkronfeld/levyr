-- Default template pin.
--
-- Additive only: one nullable settings column naming the template the
-- Templates page lists first. The Settings > Defaults form edits it. Deleting
-- the template clears the setting instead of being blocked by it. No table,
-- RLS, policy, or grant changes; `authenticated` stays SELECT-only and writes
-- stay service-role.

alter table public.settings
  add column if not exists default_template_id uuid
    references public.templates (id) on delete set null;

comment on column public.settings.default_template_id is
  'Template pinned to the top of the Templates list; NULL when none is chosen.';
