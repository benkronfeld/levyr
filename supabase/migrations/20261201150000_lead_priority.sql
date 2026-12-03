-- Lead priority: a manual Low / Medium / High ranking shown in the People table
-- right of LinkedIn and picked from a menu in the cell. Null means unset.
-- Additive only: no table, RLS, policy, or grant changes. The existing
-- table-level SELECT grant for `authenticated` covers the new column, and
-- writes stay service-role.

alter table leads
  add column if not exists priority text;

alter table leads
  add constraint leads_priority_check
  check (priority is null or priority in ('low', 'medium', 'high'));

comment on column leads.priority is
  'Manual outreach priority: low, medium, or high. Null means unset.';
