-- Idempotent step saves: a per-save id, not just a step count.
--
-- The count-based retry guard could not distinguish "already applied" from a
-- different snapshot: a remove-one/add-one edit keeps the step count equal, so
-- a retried save (lost response, or a post-commit read failure) re-ran the
-- override remap and shifted the overrides twice. The wizard now sends a
-- client-generated `p_step_save_id` per batch of unsaved edits; the sequence
-- stores the last applied id, and the remap runs only when the incoming id is
-- new. The count comparison stays as a staleness guard for a tab whose
-- snapshot no longer matches.
--
-- Additive column + function replacement only: `sequences.last_step_save_id`
-- is nullable; the old (uuid, jsonb, int[], int) overload is dropped and the
-- new signature grants service_role the same access. No table, RLS, policy, or
-- other grant changes.

alter table public.sequences
  add column last_step_save_id uuid;

comment on column public.sequences.last_step_save_id is
  'Client save id of the last applied step replacement, for override-remap idempotency.';

drop function if exists public.replace_sequence_steps(uuid, jsonb, int[], int);

create or replace function public.replace_sequence_steps(
  p_sequence_id uuid,
  p_steps jsonb,
  p_removed_positions int[] default '{}',
  p_step_count_before int default null,
  p_step_save_id uuid default null
)
returns int
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_status public.sequence_status;
  v_last_step_save_id uuid;
  v_count int;
  v_previous_count int;
  v_step jsonb;
  v_index int := 0;
  v_position_text text;
  v_days_text text;
  v_position int;
  v_days int;
  v_template_text text;
  v_template_id uuid;
  v_subject text;
  v_body text;
begin
  select s.status, s.last_step_save_id
    into v_status, v_last_step_save_id
    from public.sequences s
   where s.id = p_sequence_id
   for update;

  if not found then
    raise exception 'sequence_not_found' using errcode = 'P0002';
  end if;

  if v_status <> 'draft' then
    raise exception 'sequence_not_draft' using errcode = 'P0001';
  end if;

  if p_steps is null or jsonb_typeof(p_steps) <> 'array' then
    raise exception 'invalid_steps' using errcode = '22023';
  end if;

  v_count := jsonb_array_length(p_steps);
  if v_count = 0 then
    raise exception 'invalid_steps' using errcode = '22023';
  end if;

  for v_step in
    select elem from jsonb_array_elements(p_steps) as t(elem)
  loop
    if jsonb_typeof(v_step) <> 'object' then
      raise exception 'invalid_steps' using errcode = '22023';
    end if;

    v_position_text := v_step ->> 'position';
    v_days_text := v_step ->> 'days_after_previous';

    if v_position_text is null or v_position_text !~ '^[0-9]+$' then
      raise exception 'invalid_steps' using errcode = '22023';
    end if;
    if v_days_text is null or v_days_text !~ '^[0-9]+$' then
      raise exception 'invalid_steps' using errcode = '22023';
    end if;

    v_position := v_position_text::int;
    v_days := v_days_text::int;

    -- Positions are exactly 0..n-1 in array order.
    if v_position <> v_index then
      raise exception 'invalid_steps' using errcode = '22023';
    end if;
    if v_index = 0 and v_days <> 0 then
      raise exception 'invalid_steps' using errcode = '22023';
    end if;

    v_template_text := nullif(trim(v_step ->> 'template_id'), '');
    v_subject := nullif(trim(v_step ->> 'subject_override'), '');
    v_body := nullif(trim(v_step ->> 'body_override'), '');

    if v_template_text is null then
      -- Custom step: a body is always required. A blank subject is allowed on
      -- a follow-up only, where the send replies in the previous thread.
      if v_body is null or (v_subject is null and v_index = 0) then
        raise exception 'invalid_steps' using errcode = '22023';
      end if;
    else
      -- Template step: the id must be a UUID that still exists.
      if v_template_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'invalid_steps' using errcode = '22023';
      end if;
      v_template_id := v_template_text::uuid;
      if not exists (
        select 1 from public.templates t where t.id = v_template_id
      ) then
        raise exception 'template_not_found' using errcode = 'P0002';
      end if;
    end if;

    v_index := v_index + 1;
  end loop;

  select count(*)
    into v_previous_count
    from public.sequence_steps st
   where st.sequence_id = p_sequence_id;

  delete from public.sequence_steps st where st.sequence_id = p_sequence_id;

  insert into public.sequence_steps
    (sequence_id, position, template_id, subject_override, body_override, days_after_previous)
  select
    p_sequence_id,
    (step ->> 'position')::int,
    nullif(trim(step ->> 'template_id'), '')::uuid,
    nullif(trim(step ->> 'subject_override'), ''),
    nullif(trim(step ->> 'body_override'), ''),
    (step ->> 'days_after_previous')::int
  from jsonb_array_elements(p_steps) as t(step);

  -- Move surviving per-recipient overrides with their steps. The save id is
  -- the idempotency key: a retry of the same save skips the remap even when
  -- the new step count equals the old one. The count stays as a staleness
  -- guard for a tab whose snapshot no longer matches.
  if coalesce(cardinality(p_removed_positions), 0) > 0
     and p_step_save_id is not null
     and v_last_step_save_id is distinct from p_step_save_id
     and (p_step_count_before is null or v_previous_count = p_step_count_before) then
    perform public.remap_sequence_step_overrides(
      p_sequence_id,
      p_removed_positions
    );
  end if;

  if p_step_save_id is not null then
    update public.sequences
       set last_step_save_id = p_step_save_id
     where id = p_sequence_id;
  end if;

  -- Safety net: an override past the new end cannot belong to a step.
  delete from public.sequence_step_overrides o
   where o.sequence_id = p_sequence_id
     and o.step_position >= v_count;

  return v_count;
end;
$function$;

revoke all on function public.replace_sequence_steps(uuid, jsonb, int[], int, uuid)
  from public, anon, authenticated;
grant execute on function public.replace_sequence_steps(uuid, jsonb, int[], int, uuid)
  to service_role;

comment on function public.replace_sequence_steps(uuid, jsonb, int[], int, uuid) is
  'Replace a draft''s steps, idempotently remap per-recipient overrides for removed positions (keyed by p_step_save_id), and drop overrides past the new end — all in one transaction. service_role only.';
