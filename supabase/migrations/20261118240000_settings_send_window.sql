-- Default sending window for new sequences.
--
-- Additive only: three settings columns so the Settings > Defaults form can
-- own the timeframe the sequence wizard's stage 4 starts with. Existing
-- sequences keep their own window_days/window_start/window_end. No table, RLS,
-- or grant changes.

alter table public.settings
  add column default_window_days int[] not null default '{1,2,3,4,5}',
  add column default_window_start time not null default '09:00',
  add column default_window_end time not null default '17:00';

alter table public.settings
  add constraint settings_default_window_days_not_empty
    check (cardinality(default_window_days) > 0),
  add constraint settings_default_window_days_valid
    check (default_window_days <@ array[1, 2, 3, 4, 5, 6, 7]),
  add constraint settings_default_window_order
    check (default_window_start < default_window_end);

comment on column public.settings.default_window_days is
  'ISO weekdays (1-7) a new sequence sends on by default.';
comment on column public.settings.default_window_start is
  'Start of the default send window for a new sequence.';
comment on column public.settings.default_window_end is
  'End of the default send window for a new sequence (exclusive).';
