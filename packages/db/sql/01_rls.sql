-- Store engine — Row-Level Security (Backend §5). Idempotent / re-runnable.

-- Enable RLS (safe to re-run)
alter table public.profiles               enable row level security;
alter table public.staff_members          enable row level security;
alter table public.addresses              enable row level security;
alter table public.wishlist_items         enable row level security;
alter table public.product_reviews        enable row level security;
alter table public.products               enable row level security;
alter table public.product_options        enable row level security;
alter table public.variants               enable row level security;
alter table public.product_media          enable row level security;
alter table public.product_metafields     enable row level security;
alter table public.collections            enable row level security;
alter table public.collection_products    enable row level security;
alter table public.locations              enable row level security;
alter table public.inventory_levels       enable row level security;
alter table public.carts                  enable row level security;
alter table public.cart_items             enable row level security;
alter table public.orders                 enable row level security;
alter table public.order_items            enable row level security;
alter table public.fulfillments           enable row level security;
alter table public.order_events           enable row level security;
alter table public.payments               enable row level security;
alter table public.refunds                enable row level security;
alter table public.webhook_events         enable row level security;
alter table public.notification_log       enable row level security;
alter table public.discounts              enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.settings               enable row level security;
alter table public.audit_log              enable row level security;
alter table public.admin_notification_reads enable row level security;
-- MCP connector grants and spent OAuth codes: API (service role) only, so RLS on and no policies.
alter table public.mcp_grants             enable row level security;
alter table public.mcp_used_codes         enable row level security;

-- Catalog: public read of active/published; staff full control.
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
  for select using (status = 'active' or public.is_staff());
drop policy if exists products_staff_all on public.products;
create policy products_staff_all on public.products
  for all using (public.is_staff()) with check (public.is_staff());

drop policy if exists variants_public_read on public.variants;
create policy variants_public_read on public.variants
  for select using (is_active or public.is_staff());
drop policy if exists collections_public_read on public.collections;
create policy collections_public_read on public.collections
  for select using (published_at is not null or public.is_staff());
drop policy if exists collection_products_public_read on public.collection_products;
create policy collection_products_public_read on public.collection_products
  for select using (true);
drop policy if exists media_public_read on public.product_media;
create policy media_public_read on public.product_media for select using (true);
drop policy if exists metafields_public_read on public.product_metafields;
create policy metafields_public_read on public.product_metafields for select using (true);

-- Profiles & addresses: owner or staff.
drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles
  for select using (id = auth.uid() or public.is_staff());
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles
  for update using (id = auth.uid());
drop policy if exists addresses_owner on public.addresses;
create policy addresses_owner on public.addresses
  for all using (customer_id = auth.uid() or public.is_staff())
  with check (customer_id = auth.uid());

-- Wishlist: owner or staff (same shape as addresses).
drop policy if exists wishlist_owner on public.wishlist_items;
create policy wishlist_owner on public.wishlist_items
  for all using (customer_id = auth.uid() or public.is_staff())
  with check (customer_id = auth.uid());

-- Reviews: anyone reads approved rows (that is what the storefront renders); the
-- author additionally sees their own pending/rejected review so the PDP can show
-- "your review is awaiting approval" instead of silently swallowing it. Authors may
-- write and edit only their own row and can never set their own moderation status —
-- status transitions happen server-side via the API's service role.
drop policy if exists reviews_public_read on public.product_reviews;
create policy reviews_public_read on public.product_reviews
  for select using (status = 'approved' or customer_id = auth.uid() or public.is_staff());
drop policy if exists reviews_author_write on public.product_reviews;
create policy reviews_author_write on public.product_reviews
  for insert with check (customer_id = auth.uid());
drop policy if exists reviews_author_update on public.product_reviews;
create policy reviews_author_update on public.product_reviews
  for update using (customer_id = auth.uid()) with check (customer_id = auth.uid());
drop policy if exists reviews_author_delete on public.product_reviews;
create policy reviews_author_delete on public.product_reviews
  for delete using (customer_id = auth.uid() or public.is_staff());
drop policy if exists reviews_staff_all on public.product_reviews;
create policy reviews_staff_all on public.product_reviews
  for all using (public.is_staff()) with check (public.is_staff());

-- Orders: owning customer reads own; staff manage.
drop policy if exists orders_read on public.orders;
create policy orders_read on public.orders
  for select using (customer_id = auth.uid() or public.is_staff());
drop policy if exists orders_staff_all on public.orders;
create policy orders_staff_all on public.orders
  for all using (public.is_staff()) with check (public.is_staff());
drop policy if exists order_items_read on public.order_items;
create policy order_items_read on public.order_items
  for select using (
    public.is_staff()
    or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = auth.uid())
  );

-- Sensitive tables: staff only.
drop policy if exists payments_staff on public.payments;
create policy payments_staff on public.payments for select using (public.is_staff());
drop policy if exists refunds_staff on public.refunds;
create policy refunds_staff on public.refunds for select using (public.is_staff());
-- Outbound message log: customer phone numbers + message bodies. Staff read only; writes are
-- service_role from the API, which bypasses RLS. No customer-facing read path exists.
drop policy if exists notification_log_staff on public.notification_log;
create policy notification_log_staff on public.notification_log for select using (public.is_staff());
drop policy if exists inventory_staff on public.inventory_levels;
create policy inventory_staff on public.inventory_levels for select using (public.is_staff());
drop policy if exists discounts_staff on public.discounts;
create policy discounts_staff on public.discounts for select using (public.is_staff());
drop policy if exists settings_staff on public.settings;
create policy settings_staff on public.settings for select using (public.is_staff());
drop policy if exists audit_staff on public.audit_log;
create policy audit_staff on public.audit_log for select using (public.is_staff());

-- Admin notification read marks: private to the staff member they belong to. Even other staff
-- must not see or clear someone else's unread items — the whole point of the row is "who has
-- looked at this". Writes go through the API as service_role, which bypasses RLS.
drop policy if exists admin_notification_reads_own on public.admin_notification_reads;
create policy admin_notification_reads_own on public.admin_notification_reads
  for all using (staff_id = auth.uid() and public.is_staff())
  with check (staff_id = auth.uid() and public.is_staff());

-- Newsletter: anyone may subscribe (insert); staff read.
drop policy if exists newsletter_insert on public.newsletter_subscribers;
create policy newsletter_insert on public.newsletter_subscribers for insert with check (true);
drop policy if exists newsletter_staff_read on public.newsletter_subscribers;
create policy newsletter_staff_read on public.newsletter_subscribers for select using (public.is_staff());
