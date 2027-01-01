-- M19: the monthly won.dev budget the usage bar falls back to when won.dev's
-- balance cannot be read. Additive; null means no budget is set.

set search_path = public, extensions;

alter table public.settings
  add column wondev_monthly_budget_usd numeric(10, 2)
  constraint settings_wondev_budget_positive
  check (wondev_monthly_budget_usd > 0);
