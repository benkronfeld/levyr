-- M4 sending-engine hardening (follow-up review fixes).
--
-- Additive only.
--
-- 1. `messages.after_send_pending` marks a sent row whose next-step scheduling
--    or enrollment completion has not finished yet. The tick resumes it, so a
--    transient DB failure cannot silently stall a sequence.
-- 2. A unique `(enrollment_id, step_id)` index makes next-step creation
--    idempotent, so overlapping reconciliation cannot insert the same
--    follow-up twice (which would double-send it).

alter table public.messages
  add column after_send_pending boolean not null default false;

create index messages_after_send_pending_idx
  on public.messages (sent_at)
  where after_send_pending;

create unique index messages_enrollment_step_unique
  on public.messages (enrollment_id, step_id);
