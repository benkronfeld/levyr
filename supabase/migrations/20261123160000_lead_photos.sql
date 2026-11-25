-- Lead photos: a portrait URL discovered from Tavily image results for a
-- lead's LinkedIn profile. `photo_checked_at` records that a lookup ran, so a
-- lead with no usable image is not searched again on every page load.
-- Additive only: no table, RLS, policy, or grant changes.

alter table leads
  add column if not exists photo_url text,
  add column if not exists photo_checked_at timestamptz;

alter table leads
  drop constraint if exists leads_photo_url_check,
  add constraint leads_photo_url_check
    check (
      photo_url is null
      or (photo_url ~* '^https?://' and char_length(photo_url) <= 2000)
    );
