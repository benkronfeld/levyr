-- A lead's email is optional.
--
-- Plenty of contacts have no verified email (students, people reachable only on
-- LinkedIn), and they should still be recordable. `email` stays `citext` and
-- unique, so a real address can only belong to one lead; PostgreSQL treats
-- NULLs as distinct, so any number of leads may have no email. A blank string
-- is never stored — the app maps it to NULL — and the check below enforces it.
--
-- No other table, RLS, or grant changes. Sending still requires an address:
-- the sequence wizard classifies a lead without one as blocked, and
-- `launch_sequence()` is only ever handed eligible leads.

alter table public.leads alter column email drop not null;

alter table public.leads
  add constraint leads_email_not_blank
  check (email is null or btrim(email::text) <> '');

comment on column public.leads.email is
  'Optional and unique when present. NULL means no known email (e.g. a LinkedIn-only contact); such a lead cannot be enrolled in a sequence.';
