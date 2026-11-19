-- Tag colors and people tags.
--
-- Additive: one nullable column on `tags` and one new owner-selectable table
-- that links leads to the existing tag vocabulary. No existing table, policy,
-- or grant changes; `authenticated` stays SELECT-only and writes go through the
-- service role.
--
-- Tag colors reuse the folder/list palette (`lib/lists/folder-color.ts`): a
-- stored palette name wins and null falls back to the deterministic id hash, so
-- every tag renders a stable color without requiring a write.

set search_path = public, extensions;

alter table public.tags
  add column color text;

alter table public.tags
  add constraint tags_color_check
  check (
    color is null
    or color in (
      'red', 'orange', 'amber', 'green', 'teal', 'sky',
      'indigo', 'violet', 'fuchsia', 'pink', 'brown'
    )
  );

-- Tags apply to people as well as companies; the tag vocabulary is shared.
create table public.lead_tags (
  lead_id uuid not null references public.leads(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  primary key (lead_id, tag_id)
);

create index lead_tags_tag_id_idx on public.lead_tags (tag_id);

alter table public.lead_tags enable row level security;
create policy "Owner only" on public.lead_tags
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

revoke all on table public.lead_tags from anon, authenticated;
grant select on table public.lead_tags to authenticated;
