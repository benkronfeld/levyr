-- Keep delivered unsubscribe links working after their sequence is deleted.
--
-- Deleting a sequence removes the messages rows that back each delivered
-- tracking token, and `/u/<token>` resolves the recipient through that row.
-- Without a fallback, a recipient who clicks Unsubscribe after the owner
-- deletes the sequence would see an invalid-link page and would never be
-- suppressed — breaking "never email someone who unsubscribed" if the contact
-- is later re-enrolled.
--
-- `delete_sequence()` now archives the token and recipient address of every
-- sent message before deleting the sequence's rows. The public page still
-- prefers the live message (it can stop the enrollment), and falls back to
-- this table to add suppression and record the event.
--
-- Additive table (owner-only RLS, SELECT to `authenticated`, writes stay
-- service-role) plus a `delete_sequence` replacement. No other changes.

set search_path = public, extensions;

create table public.optout_tokens (
  tracking_token text primary key,
  email citext not null,
  created_at timestamptz not null default now()
);

comment on table public.optout_tokens is
  'Opt-out credentials from deleted sequences: token -> recipient, archived by delete_sequence() before the messages rows go.';

alter table public.optout_tokens enable row level security;
create policy "Owner only" on public.optout_tokens
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

revoke all on table public.optout_tokens from anon, authenticated;
grant select on table public.optout_tokens to authenticated;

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

  -- A delivered message's token is an unsubscribe credential: archive it so
  -- the link in that mail keeps working after the rows are gone.
  insert into public.optout_tokens (tracking_token, email)
  select m.tracking_token, m.to_email
    from public.messages m
    join public.enrollments e on e.id = m.enrollment_id
   where e.sequence_id = p_sequence_id
     and m.status = 'sent'
     and m.to_email is not null
  on conflict (tracking_token) do nothing;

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
  'Delete a sequence in any status: archive delivered opt-out tokens, pause it, then remove its messages, enrollments, overrides, and steps atomically. Refuses mid-send. service_role only.';
