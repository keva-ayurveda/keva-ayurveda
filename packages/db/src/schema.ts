/**
 * CARIBOUELK database schema (Drizzle / Postgres) — port of Backend Design §4.
 * Money is stored as integer paise (INR). All tables get RLS in migrations (Backend §5).
 */
import { sql } from 'drizzle-orm';
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  date,
  primaryKey,
  unique,
  index,
} from 'drizzle-orm/pg-core';

// ---------- enums ----------
export const staffRole = pgEnum('staff_role', ['owner', 'manager', 'staff']);
export const addressType = pgEnum('address_type', ['shipping', 'billing']);
export const productStatus = pgEnum('product_status', ['draft', 'active', 'archived']);
export const collectionType = pgEnum('collection_type', ['manual', 'automated']);
export const cartStatus = pgEnum('cart_status', ['active', 'converted', 'abandoned']);
export const recoveryStatus = pgEnum('recovery_status', ['none', 'scheduled', 'sent', 'recovered']);
export const paymentMethod = pgEnum('payment_method', ['prepaid', 'cod']);
export const orderStatus = pgEnum('order_status', ['open', 'completed', 'cancelled']);
export const paymentStatus = pgEnum('payment_status', [
  'pending',
  'cod_pending',
  'paid',
  'partially_refunded',
  'refunded',
  'failed',
  'voided',
]);
export const fulfillmentStatus = pgEnum('fulfillment_status', [
  'unfulfilled',
  'partially_fulfilled',
  'fulfilled',
  'restocked',
]);
export const deliveryStatus = pgEnum('delivery_status', [
  'not_shipped',
  'in_transit',
  'out_for_delivery',
  'delivered',
  'rto',
  'failed',
]);
/** Reverse-logistics lifecycle: customer asks → staff decides → carrier collects → we settle. */
export const returnStatus = pgEnum('return_status', [
  'requested',
  'approved',
  'pickup_scheduled',
  'in_transit',
  'received',
  'refunded',
  'rejected',
  'cancelled',
]);
export const providerStatus = pgEnum('provider_status', [
  'created',
  'authorized',
  'captured',
  'failed',
  'refunded',
]);
export const discountMethod = pgEnum('discount_method', ['automatic', 'code']);
export const discountType = pgEnum('discount_type', [
  'percentage',
  'fixed_amount',
  'free_shipping',
  'buy_x_get_y',
]);
export const appliesTo = pgEnum('applies_to', ['all', 'products', 'collections']);
export const reviewStatus = pgEnum('review_status', ['pending', 'approved', 'rejected']);
export const designAssetStatus = pgEnum('design_asset_status', ['pending', 'approved', 'rejected']);
export const printPlacement = pgEnum('print_placement', ['front', 'back', 'both']);
export const notificationChannel = pgEnum('notification_channel', ['whatsapp', 'email', 'sms']);
export const notificationStatus = pgEnum('notification_status', [
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'skipped',
]);

// ---------- identity & access ----------
export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey(), // = auth.users.id
  fullName: text('full_name'),
  phone: text('phone'),
  email: text('email'),
  marketingOptIn: boolean('marketing_opt_in').notNull().default(false),
  /**
   * Transactional WhatsApp order updates. Separate from marketingOptIn — Meta treats utility
   * and marketing as different categories with different consent expectations, and a customer
   * refusing promos must still get their shipping notification.
   */
  whatsappOptIn: boolean('whatsapp_opt_in').notNull().default(true),
  whatsappOptOutAt: timestamp('whatsapp_opt_out_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const staffMembers = pgTable('staff_members', {
  userId: uuid('user_id').primaryKey(),
  role: staffRole('role').notNull().default('staff'),
  isActive: boolean('is_active').notNull().default(true),
  /**
   * "Mark all as read" watermark for the admin activity feed — everything that happened at or
   * before this instant is read for this staff member. A watermark rather than a row per item
   * because the feed is derived from the store's own tables (see admin_notification_reads), so
   * there is no per-item row to flag and clearing 200 items must stay a single write.
   */
  notificationsSeenAt: timestamp('notifications_seen_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Per-staff read marks for individual admin notifications.
 *
 * The activity feed has no table of its own: it is assembled on read from the events that already
 * exist (orders placed, returns requested, reviews submitted…), so it can never drift from the
 * store's actual state and it works over history predating this feature. What that model cannot
 * store is "Priya read this one but Arjun hasn't", which is what this table holds.
 *
 * `key` is the feed's stable synthetic id — '<type>:<entity uuid>', e.g. 'order_placed:9f2c…'.
 * Text rather than a FK because one key can point at any of six different tables.
 *
 * Rows are only written when a single item is read; "mark all as read" bumps
 * staff_members.notifications_seen_at and deletes this staff member's rows, which by then carry
 * no information the watermark doesn't already imply. That keeps the table proportional to
 * what someone has clicked recently, not to the store's lifetime event count.
 */
export const adminNotificationReads = pgTable(
  'admin_notification_reads',
  {
    staffId: uuid('staff_id')
      .notNull()
      .references(() => staffMembers.userId, { onDelete: 'cascade' }),
    key: text('key').notNull(),
    readAt: timestamp('read_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.staffId, t.key] }),
  }),
);

export const addresses = pgTable('addresses', {
  id: uuid('id').primaryKey().defaultRandom(),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  type: addressType('type').notNull().default('shipping'),
  name: text('name'),
  phone: text('phone'),
  line1: text('line1').notNull(),
  line2: text('line2'),
  city: text('city').notNull(),
  state: text('state').notNull(),
  pincode: text('pincode').notNull(),
  country: text('country').notNull().default('IN'),
  isDefault: boolean('is_default').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------- catalog ----------
export const products = pgTable('products', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  handle: text('handle').notNull().unique(),
  description: text('description'),
  productType: text('product_type'),
  vendor: text('vendor').default('CARIBOUELK'),
  category: text('category'),
  tags: text('tags').array().notNull().default([]),
  status: productStatus('status').notNull().default('draft'),
  seoTitle: text('seo_title'),
  seoDescription: text('seo_description'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  /** Offered in the "Design Your Own" custom-print flow (Backend §16) — staff-flagged per shirt. */
  customPrintEligible: boolean('custom_print_eligible').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const productOptions = pgTable('product_options', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  position: integer('position').notNull().default(0),
});

export const variants = pgTable(
  'variants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    sku: text('sku'),
    priceAmount: integer('price_amount').notNull(),
    compareAtAmount: integer('compare_at_amount'),
    option1: text('option1'),
    option2: text('option2'),
    option3: text('option3'),
    weightGrams: integer('weight_grams').default(250),
    // Packed dimensions in cm — carriers bill on volumetric weight, so a missing value costs money.
    lengthCm: integer('length_cm').default(30),
    breadthCm: integer('breadth_cm').default(24),
    heightCm: integer('height_cm').default(3),
    hsnCode: text('hsn_code'),
    requiresShipping: boolean('requires_shipping').notNull().default(true),
    isActive: boolean('is_active').notNull().default(true),
    position: integer('position').notNull().default(0),
  },
  (t) => ({ uq: unique().on(t.productId, t.option1, t.option2, t.option3) }),
);

export const productMedia = pgTable('product_media', {
  id: uuid('id').primaryKey().defaultRandom(),
  productId: uuid('product_id')
    .notNull()
    .references(() => products.id, { onDelete: 'cascade' }),
  variantId: uuid('variant_id').references(() => variants.id, { onDelete: 'set null' }),
  // Colour this image belongs to (matches a variant's option2); null = general product image.
  color: text('color'),
  storagePath: text('storage_path').notNull(),
  alt: text('alt'),
  width: integer('width'),
  height: integer('height'),
  position: integer('position').notNull().default(0),
});

export const productMetafields = pgTable(
  'product_metafields',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    namespace: text('namespace').notNull().default('category'),
    key: text('key').notNull(),
    value: jsonb('value').notNull(),
  },
  (t) => ({ uq: unique().on(t.productId, t.namespace, t.key) }),
);

export const collections = pgTable('collections', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  handle: text('handle').notNull().unique(),
  description: text('description'),
  imagePath: text('image_path'),
  type: collectionType('type').notNull().default('manual'),
  rules: jsonb('rules'),
  isFeatured: boolean('is_featured').notNull().default(false),
  position: integer('position').notNull().default(0),
  seoTitle: text('seo_title'),
  seoDescription: text('seo_description'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
});

export const collectionProducts = pgTable(
  'collection_products',
  {
    collectionId: uuid('collection_id')
      .notNull()
      .references(() => collections.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    position: integer('position').notNull().default(0),
  },
  (t) => ({ pk: primaryKey({ columns: [t.collectionId, t.productId] }) }),
);

// ---------- inventory ----------
export const locations = pgTable('locations', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  address: jsonb('address'),
  isDefault: boolean('is_default').notNull().default(false),
});

export const inventoryLevels = pgTable(
  'inventory_levels',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    available: integer('available').notNull().default(0),
    committed: integer('committed').notNull().default(0),
    onHand: integer('on_hand').notNull().default(0),
    unavailable: integer('unavailable').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ uq: unique().on(t.variantId, t.locationId) }),
);

// ---------- custom print (Backend §16) ----------
/**
 * A customer-uploaded sticker/artwork file for the "Design Your Own" flow. One row per upload,
 * independent of any cart/order — a design is attached to a line item by id (cartItems/orderItems
 * below) rather than embedding its metadata there, so the review queue, the stored dimensions and
 * the rights-confirmation timestamp all have one home regardless of how many times the same
 * upload gets re-added to a cart.
 *
 * `storagePath` points into the private `custom-designs` Supabase bucket — there is no public URL
 * for this bucket; every read goes through the API, which mints a short-lived signed URL.
 */
export const designAssets = pgTable(
  'design_assets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    storagePath: text('storage_path').notNull(),
    originalFilename: text('original_filename'),
    sizeBytes: integer('size_bytes').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    status: designAssetStatus('status').notNull().default('pending'),
    /** Customer ticked "I own the rights to this artwork" at upload time. */
    rightsConfirmedAt: timestamp('rights_confirmed_at', { withTimezone: true }).notNull(),
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    // The admin review queue's one query: "pending designs, oldest first." Partial because the
    // overwhelming majority of rows settle into approved/rejected and never need to be scanned.
    pendingIdx: index('design_assets_pending_idx')
      .on(t.createdAt)
      .where(sql`${t.status} = 'pending'`),
  }),
);

// ---------- cart & checkout ----------
export const carts = pgTable('carts', {
  id: uuid('id').primaryKey().defaultRandom(),
  customerId: uuid('customer_id').references(() => profiles.id, { onDelete: 'set null' }),
  sessionToken: text('session_token'),
  status: cartStatus('status').notNull().default('active'),
  currency: text('currency').notNull().default('INR'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const cartItems = pgTable(
  'cart_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    cartId: uuid('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id),
    quantity: integer('quantity').notNull(),
    unitPriceAmount: integer('unit_price_amount').notNull(),
    /** Set only for a customPrintEligible variant's line — the uploaded sticker for this line. */
    designAssetId: uuid('design_asset_id').references(() => designAssets.id),
    placement: printPlacement('placement'),
  },
  (t) => ({
    // `nullsNotDistinct` (Postgres 15+) is the point: a plain (non-custom) line has NULL
    // design_asset_id/placement on every row, and without it Postgres would treat each of those
    // NULLs as distinct, breaking the existing dedupe-by-variant upsert for every non-custom
    // product. With it, two plain adds of the same variant still collide into one row exactly as
    // before, while two *different* designs on the same variant get separate rows (Backend §16).
    uq: unique().on(t.cartId, t.variantId, t.designAssetId, t.placement).nullsNotDistinct(),
  }),
);

// ---------- orders ----------
export const orders = pgTable('orders', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderNumber: text('order_number').notNull().unique(),
  cartId: uuid('cart_id').references(() => carts.id, { onDelete: 'set null' }),
  customerId: uuid('customer_id').references(() => profiles.id, { onDelete: 'set null' }),
  email: text('email'),
  phone: text('phone'),
  status: orderStatus('status').notNull().default('open'),
  paymentMethod: paymentMethod('payment_method').notNull(),
  paymentStatus: paymentStatus('payment_status').notNull().default('pending'),
  fulfillmentStatus: fulfillmentStatus('fulfillment_status').notNull().default('unfulfilled'),
  deliveryStatus: deliveryStatus('delivery_status').notNull().default('not_shipped'),
  currency: text('currency').notNull().default('INR'),
  subtotalAmount: integer('subtotal_amount').notNull(),
  discountAmount: integer('discount_amount').notNull().default(0),
  shippingAmount: integer('shipping_amount').notNull().default(0),
  taxAmount: integer('tax_amount').notNull().default(0),
  totalAmount: integer('total_amount').notNull(),
  codAmount: integer('cod_amount').notNull().default(0),
  shippingAddress: jsonb('shipping_address').notNull(),
  billingAddress: jsonb('billing_address'),
  channel: text('channel').default('online_store'),
  /**
   * Meta's own browser identifiers, snapshotted at checkout. `_fbp` identifies the browser;
   * `_fbc` encodes the ad click that brought the shopper in and is the single strongest match
   * signal a conversion can carry.
   *
   * Stored on the order rather than read from the request because the prepaid Purchase is
   * reported from confirmOrderPaid, which runs under a Razorpay webhook where no customer
   * request exists (see apps/api/src/lib/orders.ts). Reading them there would capture
   * Razorpay's connection, not the shopper's. Captured once, at the only moment the customer's
   * own browser is talking to us.
   *
   * Nullable throughout: a shopper who arrived organically has no `_fbc`, and one with an ad
   * blocker has neither.
   */
  fbp: text('fbp'),
  fbc: text('fbc'),
  /**
   * Consent snapshot taken at checkout. Separate from profiles.whatsapp_opt_in because most
   * orders are from guests who have no profile, and because a later opt-out must not rewrite
   * what the customer consented to at the time they ordered.
   */
  whatsappOptIn: boolean('whatsapp_opt_in').notNull().default(true),
  notes: text('notes'),
  placedAt: timestamp('placed_at', { withTimezone: true }),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const orderItems = pgTable('order_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  variantId: uuid('variant_id').references(() => variants.id),
  productTitle: text('product_title').notNull(),
  variantTitle: text('variant_title'),
  sku: text('sku'),
  quantity: integer('quantity').notNull(),
  unitPriceAmount: integer('unit_price_amount').notNull(),
  totalAmount: integer('total_amount').notNull(),
  imageUrl: text('image_url'),
  designAssetId: uuid('design_asset_id').references(() => designAssets.id),
  placement: printPlacement('placement'),
});

export const fulfillments = pgTable('fulfillments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('pending'),
  carrier: text('carrier'),
  trackingNumber: text('tracking_number'),
  trackingUrl: text('tracking_url'),
  deliverBy: date('deliver_by'),
  isLate: boolean('is_late').notNull().default(false),
  shippedAt: timestamp('shipped_at', { withTimezone: true }),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
});

/**
 * A customer's request to send items back. Reverse logistics mirrors forward: once approved we
 * book a Delhivery reverse pickup and the waybill/tracking columns work exactly like fulfillments.
 */
export const returnRequests = pgTable('return_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  customerId: uuid('customer_id').references(() => profiles.id, { onDelete: 'set null' }),
  status: returnStatus('status').notNull().default('requested'),
  reason: text('reason').notNull(),
  comment: text('comment'),
  /** Paise. Computed from the returned lines at request time; staff can override on refund. */
  refundAmount: integer('refund_amount').notNull().default(0),
  carrier: text('carrier'),
  waybill: text('waybill'),
  trackingUrl: text('tracking_url'),
  /** Where the courier collects from — snapshot of the order's shipping address. */
  pickupAddress: jsonb('pickup_address'),
  staffNote: text('staff_note'),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull().defaultNow(),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  pickedUpAt: timestamp('picked_up_at', { withTimezone: true }),
  receivedAt: timestamp('received_at', { withTimezone: true }),
  closedAt: timestamp('closed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const returnItems = pgTable('return_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  returnId: uuid('return_id')
    .notNull()
    .references(() => returnRequests.id, { onDelete: 'cascade' }),
  orderItemId: uuid('order_item_id')
    .notNull()
    .references(() => orderItems.id, { onDelete: 'cascade' }),
  variantId: uuid('variant_id').references(() => variants.id),
  quantity: integer('quantity').notNull(),
  /** Paise — the proportional line value being returned, so partial returns refund correctly. */
  refundAmount: integer('refund_amount').notNull().default(0),
  /** Set on receipt: damaged goods go back as unavailable rather than sellable stock. */
  restocked: boolean('restocked').notNull().default(false),
});

export const orderEvents = pgTable('order_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  type: text('type').notNull(),
  message: text('message'),
  actor: text('actor'),
  data: jsonb('data'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------- payments ----------
export const payments = pgTable('payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  provider: text('provider').notNull().default('razorpay'),
  providerOrderId: text('provider_order_id'),
  providerPaymentId: text('provider_payment_id'),
  amount: integer('amount').notNull(),
  currency: text('currency').notNull().default('INR'),
  status: providerStatus('status').notNull().default('created'),
  method: text('method'),
  capturedAt: timestamp('captured_at', { withTimezone: true }),
  raw: jsonb('raw'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const refunds = pgTable('refunds', {
  id: uuid('id').primaryKey().defaultRandom(),
  paymentId: uuid('payment_id').references(() => payments.id),
  orderId: uuid('order_id').references(() => orders.id),
  amount: integer('amount').notNull(),
  providerRefundId: text('provider_refund_id'),
  status: text('status').notNull().default('pending'),
  reason: text('reason'),
  createdBy: uuid('created_by'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const webhookEvents = pgTable(
  'webhook_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: text('provider').notNull(),
    eventId: text('event_id').notNull(),
    type: text('type'),
    payload: jsonb('payload').notNull(),
    status: text('status').notNull().default('received'),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ uq: unique().on(t.provider, t.eventId) }),
);

// ---------- discounts ----------
export const discounts = pgTable('discounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  code: text('code').unique(),
  method: discountMethod('method').notNull(),
  type: discountType('type').notNull(),
  value: integer('value'),
  appliesTo: appliesTo('applies_to').notNull().default('all'),
  prepaidOnly: boolean('prepaid_only').notNull().default(false),
  minSubtotalAmount: integer('min_subtotal_amount'),
  minQuantity: integer('min_quantity'),
  usageLimit: integer('usage_limit'),
  usageLimitPerCustomer: integer('usage_limit_per_customer'),
  usedCount: integer('used_count').notNull().default(0),
  combinesWith: jsonb('combines_with'),
  startsAt: timestamp('starts_at', { withTimezone: true }),
  endsAt: timestamp('ends_at', { withTimezone: true }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------- content & settings ----------
/**
 * Both the legal/policy pages and the editorial journal, separated by `type`.
 *
 * One table rather than two because everything else about them is identical — slug, rich
 * text body, SEO overrides, draft/published — and a second table would have meant a second
 * admin editor that drifts from this one. `type` decides which storefront route renders the
 * row: 'page' → /policies/<slug>, 'article' → /journal/<slug>. It defaults to 'page' so the
 * rows that existed before this column keep resolving exactly where they always did.
 *
 * The three columns below are article-only and stay null on a policy. `publishedAt` is
 * separate from `updatedAt` on purpose: an article is ordered and dated by when it was first
 * published, and fixing a typo two months later must not reorder the index or change the
 * date shown on the piece.
 */
export const pages = pgTable('pages', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  body: text('body'),
  seoTitle: text('seo_title'),
  seoDescription: text('seo_description'),
  status: text('status').notNull().default('draft'),
  type: text('type').notNull().default('page'),
  excerpt: text('excerpt'),
  coverImage: text('cover_image'),
  publishedAt: timestamp('published_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const contentBlocks = pgTable('content_blocks', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: text('key').notNull(),
  type: text('type').notNull(),
  data: jsonb('data').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  position: integer('position').notNull().default(0),
});

export const newsletterSubscribers = pgTable('newsletter_subscribers', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  status: text('status').notNull().default('subscribed'),
  source: text('source'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
});

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
});

export const shippingRates = pgTable('shipping_rates', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  conditions: jsonb('conditions'),
  rateAmount: integer('rate_amount').notNull().default(0),
  freePrepaid: boolean('free_prepaid').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
});

export const auditLog = pgTable('audit_log', {
  id: uuid('id').primaryKey().defaultRandom(),
  staffId: uuid('staff_id'),
  action: text('action').notNull(),
  entity: text('entity'),
  entityId: uuid('entity_id'),
  data: jsonb('data'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

// ---------- wishlist ----------
/**
 * Saved products per customer. Unique on (customer_id, product_id) so "save" is
 * idempotent — the API upserts on conflict rather than checking-then-inserting,
 * which would race across two tabs.
 */
export const wishlistItems = pgTable(
  'wishlist_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    customerProductUnique: unique('wishlist_items_customer_product_unique').on(
      t.customerId,
      t.productId,
    ),
  }),
);

// ---------- MCP connector grants ----------
/**
 * One row per AI-assistant connection made through the MCP service's OAuth (apps/mcp): an admin
 * connecting Claude to the store, or a shopper connecting their assistant to their account.
 *
 * `refresh_jti` is the id of the one refresh token currently valid for this grant. Refreshing
 * swaps it atomically for the new token's id; presenting any older refresh token means it was
 * copied, so the grant is revoked outright (refresh-token reuse detection, OAuth 2.1 §4.3.1).
 * Revoking a grant (by the shopper from their account page, or by reuse detection) stops the
 * assistant at its next refresh — access tokens are short-lived for exactly that reason.
 *
 * Only the API touches these tables (service role); RLS is on with no policies.
 */
export const mcpGrants = pgTable(
  'mcp_grants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Supabase user id of the admin or shopper who approved the connection. */
    subjectId: uuid('subject_id').notNull(),
    /** 'admin' (staff connector) or 'account' (shopper connector). */
    audience: text('audience').notNull(),
    clientName: text('client_name').notNull(),
    scopes: text('scopes').array().notNull().default([]),
    refreshJti: uuid('refresh_jti').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedReason: text('revoked_reason'),
  },
  (t) => ({ subjectIdx: index('mcp_grants_subject_idx').on(t.subjectId, t.audience) }),
);

/**
 * Authorization codes already exchanged, so a code can be redeemed once even across restarts and
 * several MCP instances. Rows are useless after `expires_at` and are pruned on insert.
 */
export const mcpUsedCodes = pgTable('mcp_used_codes', {
  jti: uuid('jti').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});

// ---------- reviews ----------
/**
 * Customer product reviews. Unique on (customer_id, product_id) so a customer has
 * one review per product — writing again edits the existing row rather than stacking
 * duplicates, which is what every storefront review UI actually means by "submit".
 *
 * Moderation: reviews from a customer with a paid order containing the product are
 * marked verified and land 'approved' immediately; everything else starts 'pending'
 * so unverified text never reaches the storefront unreviewed. Only 'approved' rows
 * are ever read publicly, so the rating average can't be moved by unmoderated text.
 */
export const productReviews = pgTable(
  'product_reviews',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    productId: uuid('product_id')
      .notNull()
      .references(() => products.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    /** 1–5 whole stars; the check constraint is added in the RLS/functions SQL. */
    rating: integer('rating').notNull(),
    title: text('title'),
    body: text('body'),
    /** Display name snapshot — a profile rename shouldn't rewrite historical reviews. */
    authorName: text('author_name'),
    /** True when the reviewer had a paid order containing this product at submit time. */
    isVerifiedPurchase: boolean('is_verified_purchase').notNull().default(false),
    status: reviewStatus('status').notNull().default('pending'),
    /** Staff reply shown under the review on the storefront. */
    staffReply: text('staff_reply'),
    staffReplyAt: timestamp('staff_reply_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    customerProductUnique: unique('product_reviews_customer_product_unique').on(
      t.customerId,
      t.productId,
    ),
    // The storefront always reads "approved reviews for one product, newest first".
    productStatusIdx: index('product_reviews_product_status_idx').on(
      t.productId,
      t.status,
      t.createdAt,
    ),
  }),
);

// ---------- notifications ----------
/**
 * One row per outbound customer notification (Backend §3.7 "log to notification_log").
 *
 * `dedupeKey` is the idempotency guard — the same shape as webhook_events(provider,event_id).
 * Every send site derives a stable key like "<orderId>:order_shipped", so a retried admin click,
 * a replayed webhook or a second tracking-poll pass can't message the customer twice. Insert
 * first, send second: the unique violation is what tells us to skip.
 */
export const notificationLog = pgTable(
  'notification_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id').references(() => profiles.id, { onDelete: 'set null' }),
    channel: notificationChannel('channel').notNull(),
    /** Provider template name, e.g. 'order_confirmation'. */
    template: text('template').notNull(),
    /** Destination as actually dialled — E.164 for WhatsApp, address for email. */
    recipient: text('recipient').notNull(),
    status: notificationStatus('status').notNull().default('queued'),
    /** Provider message id (wamid.*) — how inbound status callbacks find this row. */
    providerMessageId: text('provider_message_id'),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    /** Rendered variables, for support drill-down and template debugging. */
    payload: jsonb('payload'),
    dedupeKey: text('dedupe_key').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    dedupeUnique: unique('notification_log_dedupe_key_unique').on(t.dedupeKey),
    // Status callbacks arrive keyed only by wamid.
    providerMessageIdx: index('notification_log_provider_message_idx').on(t.providerMessageId),
    // Admin order detail reads "all notifications for this order, newest first".
    orderIdx: index('notification_log_order_idx').on(t.orderId, t.createdAt),
  }),
);
