-- Remap per-recipient step overrides when wizard steps are removed.
--
-- Overrides are keyed by step position. Removing a middle follow-up renumbers
-- every later step, so an override left at a position that still exists would
-- apply to a different step and send the wrong personalized content. The
-- wizard sends its removal events in order; each event deletes that position's
-- overrides and shifts every higher position down one.
--
-- The +1000 offset keeps the two update phases from colliding with the primary
-- key `(sequence_id, step_position, lead_id)`: a single `position - 1` update
-- can hit a row that has not moved yet. Step positions are 0..19, so the
-- temporary range is unused.
--
-- service_role only; no table, RLS, or grant changes.

create or replace function public.remap_sequence_step_overrides(
  p_sequence_id uuid,
  p_removed_positions int[]
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
declare
  v_removed int;
begin
  if p_removed_positions is null then
    return;
  end if;

  foreach v_removed in array p_removed_positions loop
    if v_removed is null or v_removed < 0 then
      raise exception 'invalid_steps' using errcode = '22023';
    end if;

    delete from public.sequence_step_overrides
     where sequence_id = p_sequence_id
       and step_position = v_removed;

    update public.sequence_step_overrides
       set step_position = step_position + 1000
     where sequence_id = p_sequence_id
       and step_position > v_removed;

    update public.sequence_step_overrides
       set step_position = step_position - 1001
     where sequence_id = p_sequence_id
       and step_position > v_removed + 1000;
  end loop;
end;
$function$;

revoke all on function public.remap_sequence_step_overrides(uuid, int[])
  from public, anon, authenticated;
grant execute on function public.remap_sequence_step_overrides(uuid, int[])
  to service_role;

comment on function public.remap_sequence_step_overrides(uuid, int[]) is
  'Apply wizard step removals to sequence_step_overrides in order: delete each removed position, shift higher positions down. service_role only.';
