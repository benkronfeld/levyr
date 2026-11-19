-- ---------------------------------------------------------------------------
-- M5 thread follow-ups: allow a blank custom subject on follow-up steps
--
-- Function replacement only. A custom step still requires a body, but its
-- subject may be blank when the step is a follow-up (array index > 0): the
-- sending engine replies in the latest sent thread and reuses that email's
-- subject. The opener (index 0) still requires a custom subject.
-- ---------------------------------------------------------------------------

create or replace function public.replace_sequence_steps(
  p_sequence_id uuid,
  p_steps jsonb
)
returns int
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_status public.sequence_status;
  v_count int;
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
  select s.status
    into v_status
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

  return v_count;
end;
$function$;

revoke all on function public.replace_sequence_steps(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.replace_sequence_steps(uuid, jsonb)
  to service_role;

comment on function public.replace_sequence_steps(uuid, jsonb) is
  'Replace all steps of a draft sequence in one transaction. service_role only.';
