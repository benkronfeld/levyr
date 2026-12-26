-- M16: link a person to a company record.
-- Additive only: no RLS, policy, or grant changes (the existing table-level
-- rules on `leads` cover the new column). `leads.company` text is left as is.

alter table public.leads
  add column if not exists company_id uuid
    references public.companies(id) on delete set null;

create index if not exists leads_company_id_idx
  on public.leads (company_id);

comment on column public.leads.company_id is
  'Linked company record, set only by an explicit action. Independent of the free-text leads.company; cleared when the company is deleted.';
