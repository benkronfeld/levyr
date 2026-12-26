-- A sequence is one intro email plus at most three follow-ups (positions 0-3).
-- NOT VALID leaves longer sequences launched earlier in place; the send engine
-- never sends their extra steps.
alter table public.sequence_steps
  add constraint sequence_steps_follow_up_limit check (position < 4) not valid;
