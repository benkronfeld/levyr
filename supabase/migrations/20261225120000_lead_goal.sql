-- Lead goal: optional free text for why this person is being contacted (for
-- example "intern at company", "mentor", or "referral"). Null means unset.
-- Additive only: no table, RLS, policy, or grant changes. The existing
-- table-level SELECT grant for `authenticated` covers the new column, and
-- writes stay service-role. Length and single-line limits are enforced by the
-- API schema.

alter table leads
  add column if not exists goal text;

comment on column leads.goal is
  'Why this person is being contacted, in free text. Null means unset.';
