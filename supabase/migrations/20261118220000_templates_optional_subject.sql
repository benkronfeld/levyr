-- Templates may omit the subject.
--
-- A follow-up template usually replies in the same Gmail thread and reuses the
-- previous message's subject, so a template no longer needs one of its own. The
-- send path already treats a blank template subject like a blank custom
-- follow-up (`lib/engine/thread.ts`); the opener still requires a subject.
--
-- Additive/nullable only: existing rows keep their subjects, and the API stores
-- a blank subject as NULL.

alter table public.templates
  alter column subject drop not null;

alter table public.templates
  add constraint templates_subject_not_blank
  check (subject is null or btrim(subject) <> '');
