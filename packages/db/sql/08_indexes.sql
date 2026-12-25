-- Store engine — covering indexes for foreign keys and the hot sort columns.
--
-- Postgres indexes the referenced side of a foreign key (the parent's primary key) but never the
-- referencing column, so every "children of this parent" read (variants of a product, items of
-- an order, media of a product…) and every delete on a parent row was a sequential scan. The
-- Supabase performance advisor (lint 0001_unindexed_foreign_keys) listed each of these.
-- Idempotent; safe to re-run. Keep it in step with packages/db/src/schema.ts when a table is
-- added: a new foreign key belongs here.

-- Catalogue
create index if not exists product_media_product_id_idx on public.product_media (product_id, "position");
create index if not exists product_media_variant_id_idx on public.product_media (variant_id);
create index if not exists product_options_product_id_idx on public.product_options (product_id);
create index if not exists collection_products_product_id_idx on public.collection_products (product_id);
create index if not exists wishlist_items_product_id_idx on public.wishlist_items (product_id);

-- Carts and orders
create index if not exists carts_customer_id_idx on public.carts (customer_id);
create index if not exists cart_items_variant_id_idx on public.cart_items (variant_id);
create index if not exists orders_customer_id_idx on public.orders (customer_id);
create index if not exists orders_cart_id_idx on public.orders (cart_id);
-- The admin's order list is newest-first; the sales reports read confirmed orders by date.
create index if not exists orders_created_at_idx on public.orders (created_at desc);
create index if not exists orders_placed_at_idx on public.orders (placed_at) where placed_at is not null;
create index if not exists order_items_order_id_idx on public.order_items (order_id);
create index if not exists order_items_variant_id_idx on public.order_items (variant_id);
create index if not exists order_events_order_id_idx on public.order_events (order_id);
create index if not exists fulfillments_order_id_idx on public.fulfillments (order_id);
create index if not exists payments_order_id_idx on public.payments (order_id);
create index if not exists refunds_order_id_idx on public.refunds (order_id);
create index if not exists refunds_payment_id_idx on public.refunds (payment_id);
create index if not exists return_requests_order_id_idx on public.return_requests (order_id);
create index if not exists return_requests_customer_id_idx on public.return_requests (customer_id);
create index if not exists return_items_return_id_idx on public.return_items (return_id);
create index if not exists return_items_order_item_id_idx on public.return_items (order_item_id);
create index if not exists return_items_variant_id_idx on public.return_items (variant_id);
create index if not exists discount_redemptions_customer_id_idx on public.discount_redemptions (customer_id);
create index if not exists prescriptions_order_id_idx on public.prescriptions (order_id);

-- Inventory
create index if not exists inventory_levels_location_id_idx on public.inventory_levels (location_id);
create index if not exists inventory_batches_location_id_idx on public.inventory_batches (location_id);
create index if not exists inventory_movements_location_id_idx on public.inventory_movements (location_id);
create index if not exists inventory_movements_batch_id_idx on public.inventory_movements (batch_id);
create index if not exists order_item_allocations_order_item_id_idx on public.order_item_allocations (order_item_id);
create index if not exists order_item_allocations_location_id_idx on public.order_item_allocations (location_id);

-- Customers, messaging, audit
create index if not exists addresses_customer_id_idx on public.addresses (customer_id);
create index if not exists notification_log_customer_id_idx on public.notification_log (customer_id);
create index if not exists appointments_assigned_to_idx on public.appointments (assigned_to);
-- The admin's audit view is newest-first.
create index if not exists audit_log_created_at_idx on public.audit_log (created_at desc);

-- Client modules (consultation: consents; yoga): only where their tables exist.
do $$
begin
  if to_regclass('public.consents') is not null then
    create index if not exists consents_wording_version_idx on public.consents (wording_version);
    create index if not exists orders_consent_code_idx on public.orders (consent_code);
    create index if not exists appointments_consent_code_idx on public.appointments (consent_code);
  end if;
  if to_regclass('public.yoga_enrolments') is not null then
    create index if not exists yoga_enrolments_course_id_idx on public.yoga_enrolments (course_id);
  end if;
end $$;
