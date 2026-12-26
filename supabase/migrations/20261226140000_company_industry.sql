-- What a company does, for example "Fintech". Researched on add or typed by hand.
alter table public.companies
  add column industry text
  constraint companies_industry_length check (char_length(industry) between 1 and 100);
