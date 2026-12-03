-- Lead location: the person's current city and state (for example "Boston, MA"),
-- shown in the People table and filled by Autofill. Additive only: no table,
-- RLS, policy, or grant changes. The existing table-level SELECT grant for
-- `authenticated` covers the new column, and writes stay service-role.

alter table leads
  add column if not exists location text;
