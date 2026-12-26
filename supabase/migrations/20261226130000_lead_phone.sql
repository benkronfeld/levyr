-- A person's phone number, typed by hand. Enrichment and autofill never fill it.
alter table public.leads
  add column phone text
  constraint leads_phone_length check (char_length(phone) between 1 and 40);
