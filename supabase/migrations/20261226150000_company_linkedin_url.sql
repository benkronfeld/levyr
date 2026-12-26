-- A company's LinkedIn page, for example https://www.linkedin.com/company/acme.
alter table public.companies
  add column linkedin_url text
  constraint companies_linkedin_url_length check (char_length(linkedin_url) between 1 and 500);
