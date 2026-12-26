-- Store engine — Storage buckets & policies (Backend §14). Idempotent.

-- Size and type limits are enforced by Storage itself, so a stolen staff session (or a bug in the
-- admin's client-side checks) cannot park a 500 MB file or an HTML/SVG page on our public domain.
-- SVG is deliberately NOT allowed in the public buckets: an SVG served from a public bucket can
-- carry script (stored XSS on the storage origin). Brand images: 5 MB; PDFs: 10 MB.
-- product-media: 2 MB and no GIF. The admin compresses every product image to WebP (max 1600px,
-- normally 50-400 KB) before upload (apps/admin/src/lib/upload.ts), so anything heavier did not
-- come through the admin. Keeps the storefront fast whatever path a file takes.
-- On re-run, limits are refreshed but `public` is left as it is (a deliberate manual change sticks).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('product-media', 'product-media', true,  2097152,
    array['image/webp', 'image/jpeg', 'image/png', 'image/avif']),
  ('brand',         'brand',         true,  5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']),
  ('invoices',      'invoices',      false, 10485760, array['application/pdf']),
  ('labels',        'labels',        false, 10485760, array['application/pdf']),
  -- Customer uploads, both private (see the note at the end of this file).
  ('prescriptions', 'prescriptions', false, 10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('return-photos', 'return-photos', false, 8388608,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do update set
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- brand: logo and other assets embedded in outbound email. Kept out of product-media because
-- email clients hotlink these forever — a product-media cleanup must not break the logo in
-- every confirmation we have ever sent. Public read is required: Gmail proxies remote images
-- and strips data URIs, so there is no way to embed the logo without a public URL.
drop policy if exists "brand public read" on storage.objects;
-- Files in a public bucket open by their URL without any policy. This policy only decides who can LIST
-- the bucket, so it is staff only.
create policy "brand public read" on storage.objects
  for select using (bucket_id = 'brand' and public.is_staff());
drop policy if exists "brand staff write" on storage.objects;
create policy "brand staff write" on storage.objects
  for insert with check (bucket_id = 'brand' and public.staff_can_any('{content,settings}'));
drop policy if exists "brand staff update" on storage.objects;
create policy "brand staff update" on storage.objects
  for update using (bucket_id = 'brand' and public.staff_can_any('{content,settings}'));

-- product-media: files open by URL for everyone; listing is staff only. Uploading needs a tab that has
-- an image field (`blog` and `yoga` are client-module tabs; harmless where a client has neither).
-- Overwriting or deleting an existing file needs a tab that manages the catalogue or content.
drop policy if exists "product-media public read" on storage.objects;
create policy "product-media public read" on storage.objects
  for select using (bucket_id = 'product-media' and public.is_staff());
drop policy if exists "product-media staff insert" on storage.objects;
create policy "product-media staff insert" on storage.objects
  for insert with check (
    bucket_id = 'product-media' and public.staff_can_any('{products,collections,content,blog,yoga}')
  );
drop policy if exists "product-media staff update" on storage.objects;
create policy "product-media staff update" on storage.objects
  for update using (bucket_id = 'product-media' and public.staff_can_any('{products,collections,content}'));
drop policy if exists "product-media staff delete" on storage.objects;
create policy "product-media staff delete" on storage.objects
  for delete using (bucket_id = 'product-media' and public.staff_can_any('{products,collections,content}'));

-- invoices / labels: staff only. No anon policy at all: the API writes with the service-role key
-- (bypasses RLS) and every read goes through a signed URL it mints.
drop policy if exists "private buckets staff read" on storage.objects;
create policy "private buckets staff read" on storage.objects
  for select using (bucket_id in ('invoices', 'labels') and public.staff_can('orders'));
drop policy if exists "private buckets staff write" on storage.objects;
create policy "private buckets staff write" on storage.objects
  for insert with check (bucket_id in ('invoices', 'labels') and public.staff_can('orders'));

-- prescriptions / return-photos: customer uploads, private. Deliberately NO policy of any kind on
-- these buckets, so neither anon, customers nor staff can list, read or write them through the
-- Storage API with their own session. The API (service-role key, bypasses RLS) chooses the path
-- and mints a signed upload URL for exactly that object; every read is a short-lived signed URL
-- the API mints after checking who is asking (and, for prescriptions, auditing the view).
-- Prescriptions are health data: a staff read policy here would bypass that audit.
