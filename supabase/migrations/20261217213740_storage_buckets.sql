-- Two PRIVATE buckets. Nobody reads or writes them directly from a browser: Express uploads with the service-role key
-- (after the magic-byte check and EXIF stripping) and hands out 15-minute signed URLs. storage.objects has row level
-- security on and we create NO policies, so the public API roles are denied by default.
-- The limits below are a second line of defence behind the checks in Express.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('item-photos',    'item-photos',    false,  5 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp']),
  ('claim-evidence', 'claim-evidence', false, 10 * 1024 * 1024, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
