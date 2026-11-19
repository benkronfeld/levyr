-- Delete a sequence in any status.
--
-- Deleting an active sequence is a stop-then-delete: the sequence is paused
-- and its enrollments, messages, events (by cascade), per-recipient overrides,
-- and steps are removed in one transaction, so nothing can send afterwards.
--
-- A plain `delete from sequences` cannot be used: `messages.step_id` has no
-- ON DELETE action, so a cascade through `sequence_steps` and `enrollments`
-- can collide. The explicit child-first deletes avoid that and keep the whole
-- operation atomic.
--
-- A row that a tick has already claimed is mid-send. The function locks the
-- sequence's message rows `for update` (waiting out an in-flight claim), then
-- refuses with `sequence_send_in_flight` if any row is `sending` or awaiting
-- its after-send scheduling. Deleting under a send could leave the engine
-- updating a row that no longer exists; the owner retries once it finishes.
--
-- Function only; no table, RLS, or grant changes.

create or replace function public.delete_sequence(p_sequence_id uuid)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $function$
begin
  perform 1
     from public.sequences s
    where s.id = p_sequence_id
      for update;

  if not found then
    raise exception 'sequence_not_found' using errcode = 'P0002';
  end if;

  -- Wait for any claim already in flight, then check what it produced.
  perform 1
     from public.messages m
     join public.enrollments e on e.id = m.enrollment_id
    where e.sequence_id = p_sequence_id
      for update of m;

  if exists (
    select 1
      from public.messages m
      join public.enrollments e on e.id = m.enrollment_id
     where e.sequence_id = p_sequence_id
       and (m.status = 'sending' or m.after_send_pending)
  ) then
    raise exception 'sequence_send_in_flight' using errcode = 'P0001';
  end if;

  -- Stop future claims before the rows they point at disappear.
  update public.sequences
     set paused_at = coalesce(paused_at, now())
   where id = p_sequence_id;

  -- Child-first: messages reference steps, events cascade from both, and
  -- manual replies keep their row with a null enrollment.
  delete from public.messages m
   using public.enrollments e
   where m.enrollment_id = e.id
     and e.sequence_id = p_sequence_id;

  delete from public.enrollments e
   where e.sequence_id = p_sequence_id;

  delete from public.sequence_step_overrides o
   where o.sequence_id = p_sequence_id;

  delete from public.sequence_steps st
   where st.sequence_id = p_sequence_id;

  delete from public.sequences s
   where s.id = p_sequence_id;
end;
$function$;

revoke all on function public.delete_sequence(uuid)
  from public, anon, authenticated;
grant execute on function public.delete_sequence(uuid)
  to service_role;

comment on function public.delete_sequence(uuid) is
  'Delete a sequence in any status: pause it, then remove its messages, enrollments, overrides, and steps atomically. Refuses mid-send. service_role only.';
