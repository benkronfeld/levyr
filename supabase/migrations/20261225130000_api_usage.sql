-- API usage ledger (M11).
--
-- One row per paid API request (DeepSeek, Tavily, Generect, Hunter): counts,
-- outcome and list price only. No column may hold free text: prompts, names,
-- addresses, search text and email content are never recorded.
--
-- Additive table (owner-only RLS, SELECT to `authenticated`, writes stay
-- service-role) plus a grouping function callable by `service_role` only. No
-- other table, RLS, policy, or grant changes.

set search_path = public, extensions;

create table public.api_usage (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  occurred_at timestamptz not null default now(),
  provider text not null,
  feature text not null,
  outcome text not null,
  model text,
  input_tokens integer not null default 0,
  cached_input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  credits integer not null default 0,
  search_depth text,
  -- List price, before any free tier.
  cost_usd numeric(12, 8) not null default 0,
  constraint api_usage_provider_valid
    check (provider in ('deepseek', 'tavily', 'generect', 'hunter')),
  constraint api_usage_feature_valid check (feature ~ '^[a-z_]{1,40}$'),
  constraint api_usage_outcome_valid
    check (outcome in ('ok', 'not_found', 'error')),
  constraint api_usage_model_valid
    check (model is null or model ~ '^[A-Za-z0-9._:/-]{1,80}$'),
  constraint api_usage_counts_non_negative check (
    input_tokens >= 0
    and cached_input_tokens >= 0
    and output_tokens >= 0
    and credits >= 0
    and cost_usd >= 0
  ),
  constraint api_usage_search_depth_valid
    check (search_depth is null or search_depth in ('basic', 'advanced'))
);

comment on table public.api_usage is
  'Ledger of paid API requests: counts, outcome and list price. No free text.';

create index api_usage_occurred_at_idx on public.api_usage (occurred_at);

alter table public.api_usage enable row level security;
create policy "Owner only" on public.api_usage
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

revoke all on table public.api_usage from anon, authenticated;
grant select on table public.api_usage to authenticated;

-- Usage grouped by (bucket start, provider, feature) in `p_timezone`.
--
-- Tavily cost is net of the free tier: the first `p_tavily_free_credits`
-- credits of each calendar month cost nothing, in time order. The scan starts
-- at the first of `p_from`'s month so the running total is complete even when
-- `p_from` is mid-month; rows before `p_from` are dropped afterwards.
--
-- Grouping here keeps the response under PostgREST's 1,000-row cap: at most
-- 32 (provider, feature) pairs per bucket, so up to 31 buckets fit.
create function public.api_usage_summary(
  p_bucket text,
  p_from date,
  p_timezone text,
  p_tavily_free_credits integer
)
returns table (
  bucket date,
  provider text,
  feature text,
  calls bigint,
  ok_calls bigint,
  not_found_calls bigint,
  error_calls bigint,
  input_tokens bigint,
  cached_input_tokens bigint,
  output_tokens bigint,
  credits bigint,
  basic_searches bigint,
  advanced_searches bigint,
  cost_usd numeric
)
language sql
stable
set search_path = public
as $$
  with scoped as (
    select u.*, u.occurred_at at time zone p_timezone as local_at
    from public.api_usage u
    where u.occurred_at >=
      (date_trunc('month', p_from::timestamp) at time zone p_timezone)
  ),
  running as (
    select
      s.*,
      -- Credits used this month up to and including this row. Partitioned by
      -- provider too, so only Tavily rows count toward the Tavily allowance.
      sum(s.credits) over (
        partition by s.provider, date_trunc('month', s.local_at)
        order by s.occurred_at, s.id
        rows between unbounded preceding and current row
      ) as month_credits
    from scoped s
  ),
  priced as (
    select
      r.*,
      case
        when r.provider <> 'tavily' or r.credits = 0 then r.cost_usd
        else r.cost_usd
          * greatest(
              0,
              least(r.credits, r.month_credits - p_tavily_free_credits)
            )
          / r.credits
      end as net_cost_usd
    from running r
  )
  select
    date_trunc(p_bucket, p.local_at)::date,
    p.provider,
    p.feature,
    count(*),
    count(*) filter (where p.outcome = 'ok'),
    count(*) filter (where p.outcome = 'not_found'),
    count(*) filter (where p.outcome = 'error'),
    sum(p.input_tokens),
    sum(p.cached_input_tokens),
    sum(p.output_tokens),
    sum(p.credits),
    count(*) filter (
      where p.provider = 'tavily'
        and p.search_depth = 'basic'
        and p.outcome <> 'error'
    ),
    count(*) filter (
      where p.provider = 'tavily'
        and p.search_depth = 'advanced'
        and p.outcome <> 'error'
    ),
    round(sum(p.net_cost_usd), 8)
  from priced p
  where p_bucket in ('day', 'week', 'month')
    and p.local_at >= p_from::timestamp
  group by 1, 2, 3
  order by 1, 2, 3;
$$;

revoke all on function public.api_usage_summary(text, date, text, integer)
  from public, anon, authenticated;
grant execute on function public.api_usage_summary(text, date, text, integer)
  to service_role;
