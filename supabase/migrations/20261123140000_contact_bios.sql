-- Contact bios: a cached three-sentence description for People and Companies,
-- generated on request through the same Tavily -> DeepSeek pipeline as the
-- Finder bio. Additive only: no table, RLS, policy, or grant changes. The
-- existing table-level SELECT grant for `authenticated` covers the new
-- columns, and writes stay service-role.

alter table leads
  add column if not exists bio text,
  add column if not exists bio_sources jsonb,
  add column if not exists bio_generated_at timestamptz;

alter table companies
  add column if not exists bio text,
  add column if not exists bio_sources jsonb,
  add column if not exists bio_generated_at timestamptz;
