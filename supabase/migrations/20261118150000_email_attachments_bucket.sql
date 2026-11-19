-- Email attachments: a public Storage bucket for composer uploads.
--
-- Infrastructure only: creates the bucket row with its limits. No public
-- table, RLS policy, or app-table grant changes.
--
-- Writes never come from anon/authenticated clients: POST /api/uploads (owner
-- gated, service role) issues a signed upload URL for one random object path,
-- and the browser uploads with that token. Reads use the public object URL so
-- links inside sent emails resolve without a session. The storage-level limits
-- below back up the server-side MIME and size checks.

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'email-attachments',
  'email-attachments',
  true,
  10485760,
  array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
