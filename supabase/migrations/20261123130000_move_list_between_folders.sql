-- Refiling a list across containers in one transaction.
--
-- Additive only: one service-role-only function. No table, RLS, policy, or
-- grant changes; `authenticated` stays SELECT-only and writes go through the
-- service role.
--
-- The caller submits the target container's complete order with the moved list
-- already in place (the same "complete sibling set" rule as reorder_lists).
-- The function changes the list's folder, validates and writes the target
-- order as positions 0..n-1, then renumbers the source container in the order
-- it already displays so the move leaves no gap. A same-container call is just
-- a reorder. Errors raise `nav_list_missing`, `nav_folder_mismatch`, or
-- `nav_reorder_mismatch`, which the route maps to HTTP 400.

set search_path = public, extensions;

create or replace function public.move_list(
  p_list_id uuid,
  p_folder_id uuid,
  p_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_type list_type;
  v_from uuid;
  v_folder_type list_type;
  v_count int;
begin
  select l.type, l.folder_id
  into v_type, v_from
  from public.lists l
  where l.id = p_list_id
  for update;

  if v_type is null then
    raise exception 'nav_list_missing' using errcode = 'P0001';
  end if;

  if p_folder_id is not null then
    select f.type into v_folder_type
    from public.folders f
    where f.id = p_folder_id
    for update;

    if v_folder_type is null or v_folder_type <> v_type then
      raise exception 'nav_folder_mismatch' using errcode = 'P0001';
    end if;
  end if;

  -- Lock both containers before rewriting them.
  perform 1
  from public.lists l
  where l.type = v_type
    and (
      l.folder_id is not distinct from p_folder_id
      or l.folder_id is not distinct from v_from
    )
  order by l.id
  for update;

  update public.lists
  set folder_id = p_folder_id
  where id = p_list_id;

  select count(*) into v_count
  from public.lists
  where type = v_type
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
           and l.type = v_type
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
    and l.type = v_type
    and l.folder_id is not distinct from p_folder_id;

  -- Renumber the source container in its existing effective order, unless the
  -- move stayed in the same container.
  if v_from is distinct from p_folder_id then
    update public.lists l
    set position = ordered.ord - 1
    from (
      select l.id,
             row_number() over (
               order by l.position asc nulls last,
                        lower(l.name) asc,
                        l.name asc,
                        l.id asc
             ) as ord
      from public.lists l
      where l.type = v_type
        and l.folder_id is not distinct from v_from
    ) as ordered
    where l.id = ordered.id;
  end if;
end;
$function$;

revoke all on function public.move_list(uuid, uuid, uuid[])
  from public, anon, authenticated;
grant execute on function public.move_list(uuid, uuid, uuid[])
  to service_role;

comment on function public.move_list(uuid, uuid, uuid[]) is
  'Refile one list, persist the target container order as positions 0..n-1, and renumber the source container. service_role only.';
