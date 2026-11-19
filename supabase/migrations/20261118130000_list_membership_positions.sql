-- M5 table row ordering: per-list manual positions for People and Companies.
--
-- Additive only: one nullable integer column on each membership table and one
-- service-role-only plpgsql function that rewrites a whole list's positions.
-- No table, RLS policy, or existing grant changes; `authenticated` stays
-- SELECT-only and writes continue through the service role.
--
-- Ordering is per list because a lead or company can belong to many lists.
-- New memberships leave `position` null, so they sort after positioned rows
-- and a list that has never been reordered keeps the newest-first default:
-- `position asc nulls last, created_at desc, id desc`.

set search_path = public, extensions;

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

alter table public.lead_list_members add column position integer;
alter table public.company_list_members add column position integer;

comment on column public.lead_list_members.position is
  'Manual row order within the list; null sorts last (newest-first fallback).';
comment on column public.company_list_members.position is
  'Manual row order within the list; null sorts last (newest-first fallback).';

-- ---------------------------------------------------------------------------
-- Rewrite one list's positions from a complete member-id array
--
-- The caller sends the full membership set in display order; this writes
-- position = 0..n-1 in one statement. The submitted set must match the list's
-- current membership exactly (same count, no duplicates, no unknown or
-- missing ids), so a stale client cannot reorder a partial or changed list.
-- ---------------------------------------------------------------------------

create or replace function public.reorder_list_members(
  p_list_id uuid,
  p_member_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_type public.list_type;
  v_member_count int;
  v_submitted int;
  v_distinct int;
begin
  select l.type
    into v_type
    from public.lists l
   where l.id = p_list_id;

  if not found then
    raise exception 'list_not_found' using errcode = 'P0002';
  end if;

  if p_member_ids is null then
    raise exception 'invalid_member_order' using errcode = '22023';
  end if;

  v_submitted := coalesce(array_length(p_member_ids, 1), 0);

  select count(distinct t.member_id)
    into v_distinct
    from unnest(p_member_ids) as t(member_id);

  if v_distinct <> v_submitted then
    raise exception 'invalid_member_order' using errcode = '22023';
  end if;

  if v_type = 'leads' then
    select count(*)
      into v_member_count
      from public.lead_list_members m
     where m.list_id = p_list_id;

    if v_member_count <> v_submitted
       or exists (
         select 1
           from public.lead_list_members m
          where m.list_id = p_list_id
            and not (m.lead_id = any (p_member_ids))
       )
       or exists (
         select 1
           from unnest(p_member_ids) as t(member_id)
          where not exists (
            select 1
              from public.lead_list_members m
             where m.list_id = p_list_id
               and m.lead_id = t.member_id
          )
       ) then
      raise exception 'invalid_member_order' using errcode = '22023';
    end if;

    update public.lead_list_members m
       set position = (t.ord - 1)::int
      from unnest(p_member_ids) with ordinality as t(member_id, ord)
     where m.list_id = p_list_id
       and m.lead_id = t.member_id;
  else
    select count(*)
      into v_member_count
      from public.company_list_members m
     where m.list_id = p_list_id;

    if v_member_count <> v_submitted
       or exists (
         select 1
           from public.company_list_members m
          where m.list_id = p_list_id
            and not (m.company_id = any (p_member_ids))
       )
       or exists (
         select 1
           from unnest(p_member_ids) as t(member_id)
          where not exists (
            select 1
              from public.company_list_members m
             where m.list_id = p_list_id
               and m.company_id = t.member_id
          )
       ) then
      raise exception 'invalid_member_order' using errcode = '22023';
    end if;

    update public.company_list_members m
       set position = (t.ord - 1)::int
      from unnest(p_member_ids) with ordinality as t(member_id, ord)
     where m.list_id = p_list_id
       and m.company_id = t.member_id;
  end if;
end;
$function$;

revoke all on function public.reorder_list_members(uuid, uuid[])
  from public, anon, authenticated;
grant execute on function public.reorder_list_members(uuid, uuid[])
  to service_role;

comment on function public.reorder_list_members(uuid, uuid[]) is
  'Rewrite a list''s membership positions from a complete ordered member-id array. service_role only.';
