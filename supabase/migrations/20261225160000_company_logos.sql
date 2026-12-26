-- Logo lookups for company names, including companies people name that are not
-- saved in Companies. Caching them means one web search per company.
--
-- Additive table (owner-only RLS, SELECT to `authenticated`, writes stay
-- service-role). No other table, RLS, policy, or grant changes.

set search_path = public, extensions;

create table public.company_logos (
  -- The normalized company name (`lib/profile/match.ts`).
  name_key text primary key,
  website text,
  logo_url text,
  -- The logo itself, a small PNG, so pages render it with no further request.
  logo_data text,
  -- Behind a transparent logo: black for a light one, white for a dark one.
  background text,
  checked_at timestamptz not null default now(),
  constraint company_logos_name_key_valid
    check (char_length(name_key) between 1 and 200),
  constraint company_logos_website_valid
    check (website is null or char_length(website) <= 500),
  constraint company_logos_logo_url_valid
    check (logo_url is null or char_length(logo_url) <= 500),
  constraint company_logos_logo_data_valid check (
    logo_data is null
    or (
      logo_data like 'data:image/png;base64,%'
      and char_length(logo_data) <= 100000
    )
  ),
  constraint company_logos_background_valid
    check (background is null or background in ('black', 'white'))
);

comment on table public.company_logos is
  'Stored logo per company name.';

alter table public.company_logos enable row level security;
create policy "Owner only" on public.company_logos
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

revoke all on table public.company_logos from anon, authenticated;
grant select on table public.company_logos to authenticated;
