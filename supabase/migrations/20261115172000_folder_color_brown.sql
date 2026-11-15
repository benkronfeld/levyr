-- Gatherer: add "brown" as an opt-in folder color.
-- Additive only; no RLS or grant changes. Brown is appended after the original
-- ten palette names, and automatic colors still hash over just those original
-- ten, so existing folders keep their assigned color. A null `color` remains
-- "automatic"; brown is only stored when a user explicitly picks it.

alter table public.folders
  drop constraint folders_color_check,
  add constraint folders_color_check check (
    color is null or color in ('red','orange','amber','green','teal','sky','indigo','violet','fuchsia','pink','brown')
  );
