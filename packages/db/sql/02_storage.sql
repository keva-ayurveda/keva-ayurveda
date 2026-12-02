-- Store engine — Storage buckets & policies (Backend §14). Idempotent.

insert into storage.buckets (id, name, public) values
  ('product-media', 'product-media', true),
  ('brand', 'brand', true),
  ('invoices', 'invoices', false),
  ('labels', 'labels', false),
  ('custom-designs', 'custom-designs', false)
on conflict (id) do nothing;

-- brand: logo and other assets embedded in outbound email. Kept out of product-media because
-- email clients hotlink these forever — a product-media cleanup must not break the logo in
-- every confirmation we have ever sent. Public read is required: Gmail proxies remote images
-- and strips data URIs, so there is no way to embed the logo without a public URL.
drop policy if exists "brand public read" on storage.objects;
create policy "brand public read" on storage.objects
  for select using (bucket_id = 'brand');
drop policy if exists "brand staff write" on storage.objects;
create policy "brand staff write" on storage.objects
  for insert with check (bucket_id = 'brand' and public.is_staff());
drop policy if exists "brand staff update" on storage.objects;
create policy "brand staff update" on storage.objects
  for update using (bucket_id = 'brand' and public.is_staff());

-- product-media: public read, staff write.
drop policy if exists "product-media public read" on storage.objects;
create policy "product-media public read" on storage.objects
  for select using (bucket_id = 'product-media');
drop policy if exists "product-media staff insert" on storage.objects;
create policy "product-media staff insert" on storage.objects
  for insert with check (bucket_id = 'product-media' and public.is_staff());
drop policy if exists "product-media staff update" on storage.objects;
create policy "product-media staff update" on storage.objects
  for update using (bucket_id = 'product-media' and public.is_staff());
drop policy if exists "product-media staff delete" on storage.objects;
create policy "product-media staff delete" on storage.objects
  for delete using (bucket_id = 'product-media' and public.is_staff());

-- invoices / labels / custom-designs: staff only. No anon policy at all for custom-designs —
-- the upload endpoint writes with the service-role key (bypasses RLS) and every read goes
-- through a signed URL minted by the API, so an anonymous customer never touches this bucket
-- directly (Backend §16).
drop policy if exists "private buckets staff read" on storage.objects;
create policy "private buckets staff read" on storage.objects
  for select using (bucket_id in ('invoices', 'labels', 'custom-designs') and public.is_staff());
drop policy if exists "private buckets staff write" on storage.objects;
create policy "private buckets staff write" on storage.objects
  for insert with check (bucket_id in ('invoices', 'labels', 'custom-designs') and public.is_staff());
