-- Gatherer M2 (Leads and Companies): query indexes.
-- Additive only; no table or policy changes. Companion to the initial schema,
-- which owns the tables and RLS. These support list membership lookups, folder
-- grouping, tag filters, and stable newest-first pagination.

create index if not exists lead_list_members_list_id_idx on public.lead_list_members (list_id, lead_id);
create index if not exists company_list_members_list_id_idx on public.company_list_members (list_id, company_id);
create index if not exists lists_folder_id_idx on public.lists (folder_id);
create index if not exists company_tags_tag_id_idx on public.company_tags (tag_id);
create unique index if not exists tags_name_lower_key on public.tags (lower(name));
create index if not exists leads_created_at_id_idx on public.leads (created_at desc, id desc);
create index if not exists companies_created_at_id_idx on public.companies (created_at desc, id desc);
