-- Company logos: the icon URL discovered from the company's website when the
-- record is created or its website changes. Additive only: no table, RLS,
-- policy, or grant changes. The existing table-level SELECT grant for
-- `authenticated` covers the new column, and writes stay service-role.

alter table companies
  add column if not exists logo_url text;

alter table companies
  drop constraint if exists companies_logo_url_check,
  add constraint companies_logo_url_check
    check (
      logo_url is null
      or (logo_url ~* '^https?://' and char_length(logo_url) <= 500)
    );
