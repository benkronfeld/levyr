-- Company priority: a manual Low / Medium / High ranking shown in the Companies
-- table, the same as leads.priority. Never filled by a lookup.

alter table companies
  add column if not exists priority text;

alter table companies
  add constraint companies_priority_check
  check (priority is null or priority in ('low', 'medium', 'high'));

comment on column companies.priority is
  'Manual outreach priority: low, medium, or high. Null means unset.';
