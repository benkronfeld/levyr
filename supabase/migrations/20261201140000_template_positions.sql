-- The Templates page owns the template order: the first row is the default.
--
-- Additive only: one nullable integer column and one service-role-only plpgsql
-- function that rewrites the whole table's positions. No table, RLS policy, or
-- existing grant changes; `authenticated` stays SELECT-only and writes continue
-- through the service role.
--
-- Rows are ordered `position asc nulls last, created_at desc nulls last,
-- id desc`. Templates created before this migration have a null position and
-- keep the previous newest-first order; a template created afterwards is
-- inserted at `position = -1`, above every rewritten `0..n-1` row, so a new
-- template lands at the top (and becomes the default) until the next drag
-- normalizes the order.

set search_path = public, extensions;

alter table public.templates add column position integer;

comment on column public.templates.position is
  'Manual list order; -1 marks a new template at the top, null falls back to newest-first.';

-- ---------------------------------------------------------------------------
-- Rewrite the whole template order from a complete template-id array
--
-- The caller sends every template id in display order; this writes position =
-- 0..n-1 in one statement. The submitted set must match the table exactly
-- (same count, no duplicates, no unknown or missing ids), so a stale client
-- cannot reorder a partial or changed list.
-- ---------------------------------------------------------------------------

create or replace function public.reorder_templates(p_template_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_total int;
  v_submitted int;
  v_distinct int;
begin
  if p_template_ids is null then
    raise exception 'invalid_template_order' using errcode = '22023';
  end if;

  v_submitted := coalesce(array_length(p_template_ids, 1), 0);

  select count(distinct t.template_id)
    into v_distinct
    from unnest(p_template_ids) as t(template_id);

  if v_submitted = 0 or v_distinct <> v_submitted then
    raise exception 'invalid_template_order' using errcode = '22023';
  end if;

  -- Lock every row so a concurrent create or delete cannot change the set
  -- between the count check and the rewrite.
  perform 1
    from public.templates
   for update;

  select count(*)
    into v_total
    from public.templates;

  if v_total <> v_submitted
     or exists (
       select 1
         from public.templates t
        where not (t.id = any (p_template_ids))
     )
     or exists (
       select 1
         from unnest(p_template_ids) as t(template_id)
        where not exists (
          select 1
            from public.templates t2
           where t2.id = t.template_id
        )
     ) then
    raise exception 'invalid_template_order' using errcode = '22023';
  end if;

  update public.templates t
     set position = (u.ord - 1)::int
    from unnest(p_template_ids) with ordinality as u(template_id, ord)
   where t.id = u.template_id;
end;
$function$;

revoke all on function public.reorder_templates(uuid[])
  from public, anon, authenticated;
grant execute on function public.reorder_templates(uuid[])
  to service_role;

comment on function public.reorder_templates(uuid[]) is
  'Rewrite the whole template order from a complete ordered id array; first id is the default. service_role only.';
