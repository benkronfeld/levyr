-- Sidebar navigation reordering: explicit positions for folders and lists.
--
-- Additive only: two nullable integer columns and two service-role-only
-- functions. No table, RLS, policy, or grant changes; `authenticated` stays
-- SELECT-only and writes go through the service role.
--
-- New folders and lists leave position null, so they sort after positioned
-- siblings (alphabetically among themselves). The effective order everywhere
-- is `position asc nulls last, name asc`.
--
-- A reorder submits the complete sibling set. Each function validates that the
-- set exactly matches the current siblings (same type; for lists, the same
-- folder including the null "unfiled" container) and then writes 0..n-1 in the
-- submitted order. A mismatch raises `nav_reorder_mismatch`, which the route
-- maps to HTTP 400. Functions take row locks so the validation and the write
-- see one snapshot of the sibling set.

set search_path = public, extensions;

alter table public.folders add column position integer;
alter table public.lists add column position integer;

comment on column public.folders.position is
  'Ascending sidebar order among folders of the same type; null sorts last by name.';
comment on column public.lists.position is
  'Ascending sidebar order among lists in the same folder (or unfiled); null sorts last by name.';

create or replace function public.reorder_folders(
  p_type list_type,
  p_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_count int;
begin
  -- Serialize concurrent reorders of the same sibling set.
  perform 1 from public.folders where type = p_type for update;

  select count(*) into v_count
  from public.folders
  where type = p_type;

  if v_count <> coalesce(array_length(p_ids, 1), 0) then
    raise exception 'nav_reorder_mismatch' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from unnest(p_ids) as submitted(id)
    where submitted.id is null
       or not exists (
         select 1
         from public.folders f
         where f.id = submitted.id
           and f.type = p_type
       )
  ) then
    raise exception 'nav_reorder_mismatch' using errcode = 'P0001';
  end if;

  if (
    select count(distinct submitted.id)
    from unnest(p_ids) as submitted(id)
  ) <> v_count then
    raise exception 'nav_reorder_mismatch' using errcode = 'P0001';
  end if;

  update public.folders f
  set position = ordered.ord - 1
  from unnest(p_ids) with ordinality as ordered(id, ord)
  where f.id = ordered.id
    and f.type = p_type;
end;
$function$;

create or replace function public.reorder_lists(
  p_type list_type,
  p_folder_id uuid,
  p_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_count int;
begin
  -- Serialize concurrent reorders of the same container.
  perform 1
  from public.lists
  where type = p_type
    and folder_id is not distinct from p_folder_id
  for update;

  select count(*) into v_count
  from public.lists
  where type = p_type
    and folder_id is not distinct from p_folder_id;

  if v_count <> coalesce(array_length(p_ids, 1), 0) then
    raise exception 'nav_reorder_mismatch' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from unnest(p_ids) as submitted(id)
    where submitted.id is null
       or not exists (
         select 1
         from public.lists l
         where l.id = submitted.id
           and l.type = p_type
           and l.folder_id is not distinct from p_folder_id
       )
  ) then
    raise exception 'nav_reorder_mismatch' using errcode = 'P0001';
  end if;

  if (
    select count(distinct submitted.id)
    from unnest(p_ids) as submitted(id)
  ) <> v_count then
    raise exception 'nav_reorder_mismatch' using errcode = 'P0001';
  end if;

  update public.lists l
  set position = ordered.ord - 1
  from unnest(p_ids) with ordinality as ordered(id, ord)
  where l.id = ordered.id
    and l.type = p_type
    and l.folder_id is not distinct from p_folder_id;
end;
$function$;

revoke all on function public.reorder_folders(list_type, uuid[])
  from public, anon, authenticated;
grant execute on function public.reorder_folders(list_type, uuid[])
  to service_role;

revoke all on function public.reorder_lists(list_type, uuid, uuid[])
  from public, anon, authenticated;
grant execute on function public.reorder_lists(list_type, uuid, uuid[])
  to service_role;

comment on function public.reorder_folders(list_type, uuid[]) is
  'Persist the full folder order for one type as positions 0..n-1. service_role only.';
comment on function public.reorder_lists(list_type, uuid, uuid[]) is
  'Persist the full list order for one folder (or unfiled when null) as positions 0..n-1. service_role only.';
