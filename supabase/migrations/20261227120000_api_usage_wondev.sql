-- Lets the usage ledger record won.dev, the finder that replaced Generect.
-- 'generect' stays allowed for the rows already written.

set search_path = public, extensions;

alter table public.api_usage drop constraint api_usage_provider_valid;
alter table public.api_usage
  add constraint api_usage_provider_valid
  check (provider in ('deepseek', 'tavily', 'wondev', 'generect', 'hunter'));
