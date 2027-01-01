-- The profile photo editor (M25): the uploaded original and its crop settings,
-- so the photo can be adjusted without a new upload.
--
-- Two additive columns on public.profile (its RLS and grants are unchanged) and
-- one private Storage bucket. profile.photo stays the saved crop.

set search_path = public, extensions;

alter table public.profile
  add column photo_original_path text,
  add column photo_crop jsonb,
  add constraint profile_photo_crop_valid
    check (photo_crop is null or jsonb_typeof(photo_crop) = 'object');

-- Private: the original is read only through short-lived signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-photos',
  'profile-photos',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
