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
-- CMS, shipping and returns. These were created without RLS, which with Supabase's default
-- grants let anon/authenticated read and write them through PostgREST (zero a shipping rate,
-- publish a page, dump return pickup addresses). Every reader is the API (Drizzle as the table
-- owner, which bypasses RLS) — nothing in storefront-kit, the admin or a client storefront queries
-- them over PostgREST — so the policies below are read-only and deliberately narrow.
alter table public.pages                  enable row level security;
alter table public.content_blocks         enable row level security;
alter table public.shipping_rates         enable row level security;
alter table public.return_requests        enable row level security;
alter table public.return_items           enable row level security;
-- API-only bookkeeping (coupon redemptions, request idempotency): RLS on, no policies.
-- `if exists` so this file still applies on a database migrated before those tables existed.
alter table if exists public.discount_redemptions enable row level security;
alter table if exists public.idempotency_keys     enable row level security;
-- Stock ledger, batches, batch allocations (migration 0002): API-only, RLS on, no policies.
-- Prescriptions are health data: no policy for anyone, including staff. Every read goes through
-- the API, which checks the role and writes an audit row (lib/permissions.ts prescription.*).
alter table if exists public.inventory_batches      enable row level security;
alter table if exists public.inventory_movements    enable row level security;
alter table if exists public.order_item_allocations enable row level security;
alter table if exists public.prescriptions          enable row level security;

-- Catalog: public read of active/published; staff read everything. No write policy: the admin
-- writes only through the API (role checks + audit log), never PostgREST, so a `for all` staff
-- policy would only let the lowest staff role bypass both. products_public_read already covers
-- staff reads, so the old products_staff_all is dropped rather than narrowed.
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
  for select using (status = 'active' or public.staff_can_any('{products,collections,inventory}'));
drop policy if exists products_staff_all on public.products;

-- Rows that hang off a product (variants, media, metafields, collection membership) are public only
-- while that product is active, so a draft's images, prices and collection links stay private
-- until it is published (imports land as drafts). Which variant COLUMNS the public can read is
-- limited separately by column grants in 03_hardening.sql (cost and stock planning are staff-only).
drop policy if exists variants_public_read on public.variants;
create policy variants_public_read on public.variants
  for select using (
    (is_active and exists (select 1 from public.products p where p.id = product_id and p.status = 'active'))
    or public.staff_can_any('{products,collections,inventory}')
  );
drop policy if exists collections_public_read on public.collections;
create policy collections_public_read on public.collections
  for select using (published_at is not null or public.staff_can_any('{products,collections,inventory}'));
drop policy if exists collection_products_public_read on public.collection_products;
create policy collection_products_public_read on public.collection_products
  for select using (
    (exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
     and exists (select 1 from public.collections c where c.id = collection_id and c.published_at is not null))
    or public.staff_can_any('{products,collections,inventory}')
  );
drop policy if exists media_public_read on public.product_media;
create policy media_public_read on public.product_media
  for select using (
    exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
    or public.staff_can_any('{products,collections,inventory}')
  );
drop policy if exists metafields_public_read on public.product_metafields;
create policy metafields_public_read on public.product_metafields
  for select using (
    exists (select 1 from public.products p where p.id = product_id and p.status = 'active')
    or public.staff_can_any('{products,collections,inventory}')
  );

-- Per-person policies wrap auth.uid() and the staff helpers in `(select …)`: Postgres then
-- evaluates them once per query (an InitPlan) instead of once per row, which is what the
-- Supabase performance advisor (lint 0003_auth_rls_initplan) flags. Same result, less work.
-- Profiles & addresses: owner or staff with the Customers tab.
drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles
  for select using (id = (select auth.uid()) or (select public.staff_can('customers')));
-- Row filter only; WHICH columns a user may change is limited by the column grant in
-- 03_hardening.sql (full_name, phone, marketing_opt_in). with check stops re-keying the row.
drop policy if exists profiles_self_update on public.profiles;
create policy profiles_self_update on public.profiles
  for update using (id = (select auth.uid())) with check (id = (select auth.uid()));
drop policy if exists addresses_owner on public.addresses;
create policy addresses_owner on public.addresses
  for all using (customer_id = (select auth.uid()) or (select public.staff_can('customers')))
  with check (customer_id = (select auth.uid()));

-- Wishlist: owner or staff (same shape as addresses).
drop policy if exists wishlist_owner on public.wishlist_items;
create policy wishlist_owner on public.wishlist_items
  for all using (customer_id = (select auth.uid()) or (select public.staff_can('customers')))
  with check (customer_id = (select auth.uid()));

-- Reviews: anyone reads approved rows (that is what the storefront renders); the
-- author additionally sees their own pending/rejected review so the PDP can show
-- "your review is awaiting approval" instead of silently swallowing it; staff read all.
-- No write policies at all: reviews are created, edited and deleted only through the API
-- (apps/api/src/routes/reviews.ts), which decides is_verified_purchase and status itself.
-- The old author insert/update policies let a customer write status='approved' and
-- is_verified_purchase=true straight through PostgREST.
drop policy if exists reviews_public_read on public.product_reviews;
create policy reviews_public_read on public.product_reviews
  for select using (status = 'approved' or customer_id = (select auth.uid()) or (select public.staff_can('reviews')));
drop policy if exists reviews_author_write on public.product_reviews;
drop policy if exists reviews_author_update on public.product_reviews;
drop policy if exists reviews_author_delete on public.product_reviews;
drop policy if exists reviews_staff_all on public.product_reviews;

-- Orders: owning customer reads own; staff read all (orders_read). Order changes go through the
-- API only, so the old orders_staff_all write policy is dropped.
drop policy if exists orders_read on public.orders;
create policy orders_read on public.orders
  for select using (customer_id = (select auth.uid()) or (select public.staff_can('orders')));
drop policy if exists orders_staff_all on public.orders;
drop policy if exists order_items_read on public.order_items;
create policy order_items_read on public.order_items
  for select using (
    (select public.staff_can('orders'))
    or exists (select 1 from public.orders o where o.id = order_id and o.customer_id = (select auth.uid()))
  );

-- Sensitive tables: staff only.
drop policy if exists payments_staff on public.payments;
create policy payments_staff on public.payments for select using (public.staff_can('orders'));
drop policy if exists refunds_staff on public.refunds;
create policy refunds_staff on public.refunds for select using (public.staff_can('orders'));
-- Outbound message log: customer phone numbers + message bodies. Staff read only; writes are
-- service_role from the API, which bypasses RLS. No customer-facing read path exists.
drop policy if exists notification_log_staff on public.notification_log;
create policy notification_log_staff on public.notification_log for select using (public.staff_can('orders'));
drop policy if exists inventory_staff on public.inventory_levels;
create policy inventory_staff on public.inventory_levels for select using (public.staff_can('inventory'));
drop policy if exists discounts_staff on public.discounts;
create policy discounts_staff on public.discounts for select using (public.staff_can('discounts'));
drop policy if exists settings_staff on public.settings;
create policy settings_staff on public.settings for select using (public.staff_can('settings'));

-- feature_flags: store-wide switches the storefront reads to decide what to offer (not secret).
-- No write policy: only the API (table owner) changes them, owner-only and audited.
alter table public.feature_flags enable row level security;
drop policy if exists feature_flags_read on public.feature_flags;
create policy feature_flags_read on public.feature_flags for select using (true);

-- otp_channel: which channel (WhatsApp or SMS) a phone gets its sign-in code on. API-only: RLS on and
-- no policy, so anon and customers can neither read which phones exist nor steer another phone's codes.
alter table public.otp_channel enable row level security;

-- WhatsApp bot: chat sessions, the reply outbox and appointments. API-only: RLS on and no policy.
-- Answers, topics and call-back requests can describe a health concern, and sessions map WhatsApp
-- ids to phones, so neither anon, customers nor staff read them directly; the admin goes through the API.
alter table public.wa_sessions enable row level security;
alter table public.wa_outbox enable row level security;
alter table public.appointments enable row level security;

-- whatsapp_opt_outs: phones that replied STOP to WhatsApp updates (guests included). API-only: RLS on and
-- no policy, so anon and customers can neither list which phones exist nor opt someone else in or out.
alter table public.whatsapp_opt_outs enable row level security;

drop policy if exists audit_staff on public.audit_log;
create policy audit_staff on public.audit_log for select using (public.staff_can('staff'));

-- Admin notification read marks: private to the staff member they belong to. Even other staff
-- must not see or clear someone else's unread items — the whole point of the row is "who has
-- looked at this". Writes go through the API as service_role, which bypasses RLS.
drop policy if exists admin_notification_reads_own on public.admin_notification_reads;
create policy admin_notification_reads_own on public.admin_notification_reads
  for all using (staff_id = (select auth.uid()) and (select public.is_staff()))
  with check (staff_id = (select auth.uid()) and (select public.is_staff()));

-- Newsletter: subscribing goes through the API (POST /v1/newsletter, apps/api/src/routes/newsletter.ts),
-- never PostgREST, so the old anon `insert with check (true)` policy is dropped; staff read.
drop policy if exists newsletter_insert on public.newsletter_subscribers;
drop policy if exists newsletter_staff_read on public.newsletter_subscribers;
create policy newsletter_staff_read on public.newsletter_subscribers for select using (public.staff_can('customers'));

-- CMS: published pages and active content blocks are public content; staff read drafts.
drop policy if exists pages_public_read on public.pages;
create policy pages_public_read on public.pages
  for select using (status = 'published' or public.staff_can('content'));
drop policy if exists content_blocks_public_read on public.content_blocks;
create policy content_blocks_public_read on public.content_blocks
  for select using (is_active or public.staff_can('content'));

-- Shipping rates: the storefront gets quotes from the API, so no public read; staff read.
drop policy if exists shipping_rates_staff on public.shipping_rates;
create policy shipping_rates_staff on public.shipping_rates for select using (public.staff_can('settings'));

-- Returns: staff read only. Customers see their returns through the API; a PostgREST owner policy
-- would also expose staff_note (internal) and is not needed by any client.
drop policy if exists return_requests_staff on public.return_requests;
create policy return_requests_staff on public.return_requests for select using (public.staff_can('returns'));
drop policy if exists return_items_staff on public.return_items;
create policy return_items_staff on public.return_items for select using (public.staff_can('returns'));
