-- Per-mailbox signature: HTML authored in the Settings > Mailboxes signature
-- dialog and appended to every email sent from that mailbox (sequence steps
-- and Inbox replies). Null means no signature.
-- Additive only: no table, RLS, policy, or grant changes. The existing
-- table-level SELECT grant for `authenticated` covers the new column, and
-- writes stay service-role.

alter table mailboxes
  add column if not exists signature text;

alter table mailboxes
  add constraint mailboxes_signature_length
  check (signature is null or char_length(signature) <= 20000);

comment on column mailboxes.signature is
  'Authored HTML signature appended to emails sent from this mailbox. Null means none.';
