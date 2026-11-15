-- Gatherer: user-selected folder colors.
-- Additive only; table-level grants/RLS already cover new columns. A null
-- `color` means "automatic": the UI derives a stable palette color from the
-- folder id, so existing folders need no backfill.

alter table public.folders
  add column color text,
  add constraint folders_color_check check (
    color is null or color in ('red','orange','amber','green','teal','sky','indigo','violet','fuchsia','pink')
  );
