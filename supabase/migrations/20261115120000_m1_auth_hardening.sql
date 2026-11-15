-- M1 auth hardening.
--
-- Supabase's default privileges can grant INSERT/UPDATE/DELETE to anon and
-- authenticated on public tables. The app writes exclusively through
-- service-role route handlers, so client sessions must be read-only.
--
-- Keep SELECT for authenticated (RLS still restricts it to the owner), revoke
-- all writes, and make future public tables follow the same rule.

revoke insert, update, delete, truncate, references, trigger
  on all tables in schema public
  from anon, authenticated;

revoke select on all tables in schema public from anon;

grant select on
  settings, mailboxes, templates, sequences, sequence_steps, folders, lists,
  leads, lead_list_members, companies, tags, company_tags, company_list_members,
  found_emails, enrollments, messages, events, manual_replies, suppression,
  spike_sends
to authenticated;

alter default privileges in schema public
  revoke insert, update, delete, truncate, references, trigger
  on tables from anon, authenticated;

alter default privileges in schema public
  revoke select on tables from anon;
