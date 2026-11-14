-- Gatherer MVP schema.
-- Source of truth: gatherer-project-spec.md section 2.3.
--
-- Prerequisites (gatherer-setup-checklist.md C.1-C.2): pg_cron, pg_net, citext and
-- pgcrypto are enabled, and the single owner account exists in Supabase Auth.
--
-- RLS: every application table is owner-only. Reads use the authenticated session;
-- all writes go through route handlers using the service role (spec 2.3, 2.5).

set search_path = public, extensions;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------

create type list_type as enum ('leads', 'companies');
create type mailbox_status as enum ('active', 'paused', 'disconnected');
create type sequence_status as enum ('draft', 'active', 'completed');
create type enrollment_status as enum ('active', 'replied', 'bounced', 'completed', 'stopped');
create type message_status as enum ('scheduled', 'sending', 'sent', 'failed', 'cancelled');
create type event_type as enum ('open', 'reply', 'bounce', 'unsubscribe');

-- ---------------------------------------------------------------------------
-- Settings (single row)
-- ---------------------------------------------------------------------------

create table settings (
  id int primary key default 1 check (id = 1),
  default_daily_cap int not null default 50,   -- applied to each newly connected mailbox
  timezone text not null default 'America/New_York',
  min_gap_seconds int not null default 120,
  max_gap_seconds int not null default 300
);

-- ---------------------------------------------------------------------------
-- Sending
-- ---------------------------------------------------------------------------

create table mailboxes (
  id uuid primary key default gen_random_uuid(),
  address text unique not null,
  refresh_token_enc text not null,
  status mailbox_status not null default 'active',
  daily_cap int not null default 50 check (daily_cap >= 0),   -- per-mailbox limit, editable in app
  history_id text,
  next_send_not_before timestamptz,
  created_at timestamptz default now()
);

create table templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  subject text not null,
  body text not null,
  created_at timestamptz default now()
);

create table sequences (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null,
  status sequence_status not null default 'draft',
  mailbox_id uuid references mailboxes(id),
  window_days int[] not null default '{1,2,3,4,5}',   -- ISO weekdays
  window_start time not null default '09:00',
  window_end time not null default '17:00',
  timezone text not null default 'America/New_York',
  include_optout boolean not null default false,
  launched_at timestamptz,
  created_at timestamptz default now()
);

create table sequence_steps (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references sequences(id) on delete cascade,
  position int not null,
  template_id uuid references templates(id),
  subject_override text,
  body_override text,                 -- used when AI-personalized or customized
  days_after_previous int not null default 0,
  unique (sequence_id, position)
);

-- ---------------------------------------------------------------------------
-- People and companies
-- ---------------------------------------------------------------------------

create table folders (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type list_type not null
);

create table lists (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type list_type not null,
  folder_id uuid references folders(id) on delete set null   -- nullable: unfiled allowed
);

create table leads (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email citext unique not null,
  linkedin_url text,
  company text,                        -- plain text in MVP
  job_title text,
  created_at timestamptz default now()
);

create table lead_list_members (
  lead_id uuid references leads(id) on delete cascade,
  list_id uuid references lists(id) on delete cascade,
  primary key (lead_id, list_id)
);

create table companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  website text,
  location text,
  size text,
  created_at timestamptz default now()
);

create table tags (
  id uuid primary key default gen_random_uuid(),
  name text unique not null
);

create table company_tags (
  company_id uuid references companies(id) on delete cascade,
  tag_id uuid references tags(id) on delete cascade,
  primary key (company_id, tag_id)
);

create table company_list_members (
  company_id uuid references companies(id) on delete cascade,
  list_id uuid references lists(id) on delete cascade,
  primary key (company_id, list_id)
);

-- ---------------------------------------------------------------------------
-- Finder (staging + cache)
-- ---------------------------------------------------------------------------

create table found_emails (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  domain text not null,
  email text,
  hunter_status text,                  -- valid | accept_all | unknown
  provider text not null default 'hunter',
  bio text,                            -- 3-sentence bio generated from Tavily results
  bio_sources jsonb,                   -- Tavily result URLs the bio is grounded in
  bio_generated_at timestamptz,
  looked_up_at timestamptz default now()
);
create unique index found_emails_lookup
  on found_emails (lower(full_name), lower(domain), provider);

-- ---------------------------------------------------------------------------
-- Engine
-- ---------------------------------------------------------------------------

create table enrollments (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid not null references sequences(id) on delete cascade,
  lead_id uuid not null references leads(id),
  status enrollment_status not null default 'active',
  current_step int not null default 0,
  created_at timestamptz default now()
);
-- A lead cannot be in two active sequences
create unique index one_active_enrollment_per_lead
  on enrollments (lead_id) where status = 'active';

create table messages (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references enrollments(id) on delete cascade,
  step_id uuid not null references sequence_steps(id),
  scheduled_at timestamptz not null,
  status message_status not null default 'scheduled',
  attempts int not null default 0,
  next_attempt_at timestamptz,
  rfc822_message_id text,
  gmail_message_id text,
  thread_id text,
  tracking_token text unique not null,
  rendered_subject text,
  sent_at timestamptz,
  error text
);
create index messages_due on messages (scheduled_at) where status = 'scheduled';

create table events (
  id uuid primary key default gen_random_uuid(),
  message_id uuid references messages(id) on delete cascade,
  enrollment_id uuid references enrollments(id) on delete cascade,
  type event_type not null,
  occurred_at timestamptz not null default now(),
  snippet text,                        -- replies only
  probable_proxy boolean default false -- opens only
);

-- Replies Ben sends from the Inbox (separate from sequence messages; no cap, no pixel)
create table manual_replies (
  id uuid primary key default gen_random_uuid(),
  mailbox_id uuid not null references mailboxes(id),
  enrollment_id uuid references enrollments(id) on delete set null,
  thread_id text not null,
  gmail_message_id text,
  body text not null,
  status text not null default 'sent',   -- sent | failed
  error text,
  sent_at timestamptz default now()
);

create table suppression (
  id uuid primary key default gen_random_uuid(),
  email citext,
  domain text,
  reason text not null,                -- unsubscribe | bounce | manual
  created_at timestamptz default now(),
  check (email is not null or domain is not null)
);

-- ---------------------------------------------------------------------------
-- RLS helpers and policies
--
-- The app has one owner. Rather than hard-coding an email or UUID, record the
-- owner's auth user in a private table and let policies call is_owner().
-- Signups are disabled (checklist C.2), so auth.users holds exactly one user.
-- ---------------------------------------------------------------------------

create table app_owner (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table app_owner enable row level security;   -- no policy: deny all client access
revoke all on table app_owner from anon, authenticated;

create function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.app_owner where user_id = auth.uid()
  );
$$;

revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated;

-- Seed the owner from the single existing Auth user. If this inserts nothing
-- (no user, or more than one), add the correct UUID to app_owner manually.
insert into public.app_owner (user_id)
select id from auth.users
where (select count(*) from auth.users) = 1
on conflict do nothing;

alter table settings enable row level security;
create policy "Owner only" on settings
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table mailboxes enable row level security;
create policy "Owner only" on mailboxes
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table templates enable row level security;
create policy "Owner only" on templates
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table sequences enable row level security;
create policy "Owner only" on sequences
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table sequence_steps enable row level security;
create policy "Owner only" on sequence_steps
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table folders enable row level security;
create policy "Owner only" on folders
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table lists enable row level security;
create policy "Owner only" on lists
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table leads enable row level security;
create policy "Owner only" on leads
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table lead_list_members enable row level security;
create policy "Owner only" on lead_list_members
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table companies enable row level security;
create policy "Owner only" on companies
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table tags enable row level security;
create policy "Owner only" on tags
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table company_tags enable row level security;
create policy "Owner only" on company_tags
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table company_list_members enable row level security;
create policy "Owner only" on company_list_members
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table found_emails enable row level security;
create policy "Owner only" on found_emails
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table enrollments enable row level security;
create policy "Owner only" on enrollments
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table messages enable row level security;
create policy "Owner only" on messages
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table events enable row level security;
create policy "Owner only" on events
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table manual_replies enable row level security;
create policy "Owner only" on manual_replies
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

alter table suppression enable row level security;
create policy "Owner only" on suppression
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());

-- Client reads only; writes go through service-role route handlers.
grant usage on schema public to authenticated;
grant select on
  settings, mailboxes, templates, sequences, sequence_steps, folders, lists,
  leads, lead_list_members, companies, tags, company_tags, company_list_members,
  found_emails, enrollments, messages, events, manual_replies, suppression
to authenticated;

-- ---------------------------------------------------------------------------
-- Seed the single settings row (spec 2.3)
-- ---------------------------------------------------------------------------

insert into settings (id) values (1) on conflict (id) do nothing;
