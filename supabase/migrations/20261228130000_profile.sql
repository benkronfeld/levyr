-- The owner's profile (Settings > Profile): name, photo, social links, and
-- uploaded documents such as resumes and cover letters.
--
-- Two additive tables (owner-only RLS, SELECT to `authenticated`, writes stay
-- service-role) and one private Storage bucket. No other table, RLS, policy, or
-- grant changes.

set search_path = public, extensions;

create table public.profile (
  id integer primary key default 1,
  full_name text,
  -- A small resized photo, so the page renders it with no further request.
  photo text,
  linkedin_url text,
  instagram_url text,
  github_url text,
  website_url text,
  updated_at timestamptz not null default now(),
  constraint profile_single_row check (id = 1),
  constraint profile_full_name_valid
    check (full_name is null or char_length(full_name) between 1 and 120),
  constraint profile_photo_valid check (
    photo is null
    or (photo like 'data:image/jpeg;base64,%' and char_length(photo) <= 200000)
  ),
  constraint profile_links_valid check (
    coalesce(char_length(linkedin_url), 0) <= 500
    and coalesce(char_length(instagram_url), 0) <= 500
    and coalesce(char_length(github_url), 0) <= 500
    and coalesce(char_length(website_url), 0) <= 500
  )
);

create table public.profile_documents (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  storage_path text not null unique,
  content_type text not null,
  size_bytes integer not null,
  created_at timestamptz not null default now(),
  constraint profile_documents_file_name_valid
    check (char_length(file_name) between 1 and 200),
  constraint profile_documents_size_valid check (size_bytes >= 0)
);

alter table public.profile enable row level security;
create policy "Owner only" on public.profile
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());
revoke all on table public.profile from anon, authenticated;
grant select on table public.profile to authenticated;

alter table public.profile_documents enable row level security;
create policy "Owner only" on public.profile_documents
  for all to authenticated
  using (public.is_owner())
  with check (public.is_owner());
revoke all on table public.profile_documents from anon, authenticated;
grant select on table public.profile_documents to authenticated;

-- Private: files are read only through short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-documents',
  'profile-documents',
  false,
  10485760,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
