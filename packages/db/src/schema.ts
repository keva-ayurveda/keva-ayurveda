/**
 * Store database schema (Drizzle / Postgres) — port of Backend Design §4.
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
  uniqueIndex,
  check,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';
import { consents } from './schema-consent'; // consent (Keva-owned, see CONSENT.md)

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
export const notificationChannel = pgEnum('notification_channel', ['whatsapp', 'email', 'sms']);
export const notificationStatus = pgEnum('notification_status', [
  'queued',
  'sent',
  'delivered',
  'read',
  'failed',
  'skipped',
]);
/**
 * Why a stock figure changed. Every change to inventory_levels or inventory_batches writes one
 * inventory_movements row with one of these kinds (lib/inventory.ts is the only writer).
 */
export const inventoryMovementKind = pgEnum('inventory_movement_kind', [
  'receive', // goods in from a supplier (on hand and available go up)
  'adjust', // manual correction, + or −, with a reason
  'count', // stock count: on hand set to the counted figure
  'reserve', // checkout intent: available → committed
  'release', // reservation expired, payment failed or order cancelled before capture: committed → available
  'commit', // payment confirmed: committed and on hand go down (the units are sold)
  'return_restock', // returned goods back into sellable stock
  'return_damaged', // returned goods kept, but as unavailable
  'damage', // sellable → unavailable (damaged, quarantined, recalled)
  'expire', // batch past its expiry date: sellable → unavailable
  'write_off', // unavailable units destroyed or disposed of: leave on hand
  'transfer_out', // moved to another location
  'transfer_in', // arrived from another location
]);
export const prescriptionStatus = pgEnum('prescription_status', ['pending', 'approved', 'rejected']);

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
  /**
   * Admin tabs this member may open (ids from ADMIN_TABS in @store/core). null = every tab, which is
   * every existing row and the default; [] = none, only their own account. Owners ignore it. What
   * they may do inside a tab is still decided by `role` (apps/api/src/lib/permissions.ts).
   */
  tabs: text('tabs').array(),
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
  vendor: text('vendor'),
  category: text('category'),
  tags: text('tags').array().notNull().default([]),
  status: productStatus('status').notNull().default('draft'),
  seoTitle: text('seo_title'),
  seoDescription: text('seo_description'),
  /**
   * GST rate for this product in basis points (500 = 5%). Null uses the store-wide rate in
   * settings.tax. Order lines snapshot the rate they were sold at.
   */
  taxRateBps: integer('tax_rate_bps'),
  /**
   * Prescription-only item: checkout needs an approved prescription when the store's
   * prescription gate is on (settings.prescriptions.mode). Off by default for every store.
   */
  rxRequired: boolean('rx_required').notNull().default(false),
  publishedAt: timestamp('published_at', { withTimezone: true }),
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
    /** Paise per unit, for stock valuation and margin. Never shown to customers. */
    costAmount: integer('cost_amount'),
    /** Alert when available stock across locations falls to this. Null uses settings.inventory. */
    lowStockThreshold: integer('low_stock_threshold'),
    /**
     * Stock is held in batches (lot number, manufacture and expiry dates) and sold first-expiry,
     * first-out. Needed for medicines, food and cosmetics. When on, the batches at a location add
     * up to that location's on-hand figure.
     */
    trackBatches: boolean('track_batches').notNull().default(false),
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
  /** Short staff-facing code (WH-BLR, STORE-MYS). */
  code: text('code').unique(),
  address: jsonb('address'),
  isDefault: boolean('is_default').notNull().default(false),
  /** Inactive locations keep their history but take no new stock and fill no orders. */
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * One lot of a batch-tracked variant at one location. `quantity` is the physical units of this
 * lot still on hand there, sellable or not; for a variant with track_batches the lots at a
 * location sum to inventory_levels.on_hand. Sales draw from the earliest expiry first (FEFO).
 */
export const inventoryBatches = pgTable(
  'inventory_batches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id')
      .notNull()
      .references(() => locations.id, { onDelete: 'cascade' }),
    batchNumber: text('batch_number').notNull(),
    mfgDate: date('mfg_date'),
    expiryDate: date('expiry_date'),
    quantity: integer('quantity').notNull().default(0),
    /** Paise per unit paid for this lot. */
    unitCostAmount: integer('unit_cost_amount'),
    supplier: text('supplier'),
    notes: text('notes'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    /** Set when the expiry job moved this lot's units to unavailable, so it runs once per lot. */
    expiredAt: timestamp('expired_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    uq: unique().on(t.variantId, t.locationId, t.batchNumber),
    expiryIdx: index('inventory_batches_expiry_idx').on(t.expiryDate),
    qtyNonNegative: check('inventory_batches_quantity_nonneg', sql`${t.quantity} >= 0`),
  }),
);

/**
 * Append-only stock ledger: one row per change to a stock figure, with the signed change to each
 * bucket of inventory_levels. Replaying a variant's rows reproduces its current levels. Written
 * only by lib/inventory.ts inside the same transaction as the change; never updated or deleted
 * by the application.
 */
export const inventoryMovements = pgTable(
  'inventory_movements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    variantId: uuid('variant_id')
      .notNull()
      .references(() => variants.id, { onDelete: 'cascade' }),
    locationId: uuid('location_id').references(() => locations.id, { onDelete: 'set null' }),
    batchId: uuid('batch_id').references(() => inventoryBatches.id, { onDelete: 'set null' }),
    kind: inventoryMovementKind('kind').notNull(),
    /** Units moved, always positive; the deltas carry the direction. */
    quantity: integer('quantity').notNull(),
    deltaOnHand: integer('delta_on_hand').notNull().default(0),
    deltaAvailable: integer('delta_available').notNull().default(0),
    deltaCommitted: integer('delta_committed').notNull().default(0),
    deltaUnavailable: integer('delta_unavailable').notNull().default(0),
    /** Staff-chosen reason for adjust/damage/write_off/count (e.g. 'damaged', 'theft', 'cycle_count'). */
    reason: text('reason'),
    /** What caused it: 'order' | 'return' | 'manual' | 'receipt' | 'transfer' | 'count' | 'import' | 'system'. */
    referenceType: text('reference_type'),
    referenceId: uuid('reference_id'),
    /** Staff user for manual changes; null for checkout, webhooks and jobs. */
    actorUserId: uuid('actor_user_id'),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    variantIdx: index('inventory_movements_variant_idx').on(t.variantId, t.createdAt),
    refIdx: index('inventory_movements_ref_idx').on(t.referenceType, t.referenceId),
  }),
);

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
  },
  (t) => ({ uq: unique().on(t.cartId, t.variantId) }),
);

// ---------- orders ----------
export const orders = pgTable(
  'orders',
  {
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
    /** The consent recorded at checkout (consents.code). consent (Keva-owned, see CONSENT.md) */
    consentCode: text('consent_code').references(() => consents.code, { onDelete: 'set null' }),
    notes: text('notes'),
    /**
     * The prescription checkout accepted for this order (store-operations §4). Kept on the order
     * because prescriptions.order_id moves to the latest order when an approved prescription is
     * reused: the fulfilment hold follows this column, so each order is held on its own
     * prescription's status.
     */
    prescriptionId: uuid('prescription_id').references((): AnyPgColumn => prescriptions.id, { onDelete: 'set null' }),
    placedAt: timestamp('placed_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ prescriptionIdx: index('orders_prescription_idx').on(t.prescriptionId) }),
);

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
  /** Snapshots taken at checkout and never recalculated (business rule BR-02). */
  hsnCode: text('hsn_code'),
  taxRateBps: integer('tax_rate_bps'),
  /** Paise of GST contained in (inclusive) or added to (exclusive) this line. */
  taxAmount: integer('tax_amount').notNull().default(0),
  /** Paise of the order discount allocated to this line. */
  discountAmount: integer('discount_amount').notNull().default(0),
  /**
   * Units of this line not held in stock: a payment that landed after the reservation expired
   * could not reserve them again (store-operations §1). Stock is committed, released and restocked
   * for quantity − stock_short_qty, and the order is held from fulfilment while any line is short.
   */
  stockShortQty: integer('stock_short_qty').notNull().default(0),
});

/**
 * Which batch each sold unit came from, recorded when stock is committed. Answers "which orders
 * received lot X" for a recall, and lets a return go back into the lot it came from.
 */
export const orderItemAllocations = pgTable(
  'order_item_allocations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    orderItemId: uuid('order_item_id')
      .notNull()
      .references(() => orderItems.id, { onDelete: 'cascade' }),
    batchId: uuid('batch_id').references(() => inventoryBatches.id, { onDelete: 'set null' }),
    locationId: uuid('location_id').references(() => locations.id, { onDelete: 'set null' }),
    /** Snapshots, so the record survives the batch row being removed. */
    batchNumber: text('batch_number'),
    expiryDate: date('expiry_date'),
    quantity: integer('quantity').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ batchIdx: index('order_item_allocations_batch_idx').on(t.batchId) }),
);

export const fulfillments = pgTable('fulfillments', {
  id: uuid('id').primaryKey().defaultRandom(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  status: text('status').notNull().default('pending'),
  carrier: text('carrier'),
  trackingNumber: text('tracking_number'),
  trackingUrl: text('tracking_url'),
  /** The carrier's own booking id when cancel/label need more than the AWB (Shiprocket shipment id). */
  carrierRef: text('carrier_ref'),
  deliverBy: date('deliver_by'),
  isLate: boolean('is_late').notNull().default(false),
  shippedAt: timestamp('shipped_at', { withTimezone: true }),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
});

/**
 * A customer's request to send items back. Reverse logistics mirrors forward: once approved we
 * book a reverse pickup with the store's carrier and the waybill/tracking columns work exactly like fulfillments.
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
  /** Storage paths of the customer's photos (private bucket `return-photos`), at most 5. */
  photos: jsonb('photos').$type<string[]>().notNull().default([]),
  /** Paise. Computed from the returned lines at request time; staff can override on refund. */
  refundAmount: integer('refund_amount').notNull().default(0),
  carrier: text('carrier'),
  waybill: text('waybill'),
  trackingUrl: text('tracking_url'),
  /** The carrier's own booking id for the reverse leg (Shiprocket shipment id). */
  carrierRef: text('carrier_ref'),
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
export const payments = pgTable(
  'payments',
  {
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
  },
  (t) => ({
    /**
     * One gateway payment can settle exactly one order. Without this a single captured payment
     * could be replayed against a second order. Nullable on purpose: rows sit at NULL until the
     * payment lands, and Postgres treats NULLs as distinct.
     */
    providerPaymentUq: uniqueIndex('payments_provider_payment_id_uq').on(t.providerPaymentId),
  }),
);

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
  (t) => ({
    uq: unique().on(t.provider, t.eventId),
    // The WhatsApp bot job polls unfinished events every 5 s; processed ones are the bulk of the table.
    receivedIdx: index('webhook_events_received_idx').on(t.createdAt).where(sql`status = 'received'`),
  }),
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

/**
 * One row per order that used a discount, written in the same transaction that commits the
 * order (payment confirmed, or a no-advance COD order placed) and bumps discounts.used_count.
 * It is what `usage_limit_per_customer` is counted against: by customer id when the buyer was
 * signed in, and by lower-cased email either way, so a guest can't reuse a one-per-customer
 * code just by checking out logged out. Unique on order_id because an order carries at most one
 * monetary discount (@store/core computeTotals picks the single best) and a retried
 * confirmation must not count twice.
 */
export const discountRedemptions = pgTable(
  'discount_redemptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    discountId: uuid('discount_id')
      .notNull()
      .references(() => discounts.id, { onDelete: 'cascade' }),
    orderId: uuid('order_id')
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id').references(() => profiles.id, { onDelete: 'set null' }),
    /** Lower-cased and trimmed, so the per-customer count isn't dodged by capitalisation. */
    email: text('email'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    discountCustomerIdx: index('discount_redemptions_discount_customer_idx').on(t.discountId, t.customerId),
    discountEmailIdx: index('discount_redemptions_discount_email_idx').on(t.discountId, t.email),
  }),
);

// ---------- idempotency ----------
/**
 * Stored responses for client-supplied Idempotency-Key headers, so a double-submitted checkout
 * returns the first attempt's result even when the retry lands on another instance or after a
 * restart (an in-memory map could do neither). `scope` namespaces the key — checkout uses
 * 'checkout:<cartId>' — so one client's key can never surface another cart's response. Rows
 * older than 24h are ignored by readers and overwritten on the next insert of the same key.
 */
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    key: text('key').notNull(),
    scope: text('scope').notNull(),
    response: jsonb('response').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({ pk: primaryKey({ columns: [t.scope, t.key] }) }),
);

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

/**
 * Store-wide feature switches (declared in @store/core FEATURE_FLAGS). Not secret: anon may read
 * them. Written only by the store's developer, directly in the table (docs/feature-flags.md).
 */
export const featureFlags = pgTable('feature_flags', {
  key: text('key').primaryKey(),
  enabled: boolean('enabled').notNull().default(false),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  updatedBy: uuid('updated_by'),
});

/**
 * How a phone number gets its sign-in code: WhatsApp first, SMS once WhatsApp has failed for it
 * (Meta error 131026, not on WhatsApp) or the customer asked for SMS. API-only (RLS on, no policy).
 * Never stores the code itself.
 */
export const otpChannel = pgTable('otp_channel', {
  /** Normalized: digits with country code, no "+" (lib/phone.ts). */
  phone: text('phone').primaryKey(),
  /** wamid of the last WhatsApp code sent, so a failed status can be traced back to this phone. */
  lastMessageId: text('last_message_id'),
  /** 'whatsapp' | 'sms'. Null means no preference yet (WhatsApp is tried). */
  preferred: text('preferred'),
  /** Why `preferred` was set: 'not_on_whatsapp' | 'user_choice'. */
  reason: text('reason'),
  /** When `preferred` was set; an SMS preference lapses after 30 days so WhatsApp is retried. */
  preferredAt: timestamp('preferred_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  lastMessageIdx: index('otp_channel_last_message_idx').on(t.lastMessageId),
}));

// ---------- WhatsApp bot ----------
/**
 * One row per WhatsApp customer talking to the menu bot (apps/api/src/lib/whatsapp-bot). API-only
 * (RLS on, no policy): `answers` can hold health concerns.
 */
export const waSessions = pgTable('wa_sessions', {
  /** The customer's business-scoped user id (BSUID), or their phone when Meta sent no BSUID. */
  userId: text('user_id').primaryKey(),
  /** What `userId` holds: 'bsuid' | 'phone'. A phone key is never sent as a `recipient`. */
  userIdKind: text('user_id_kind').notNull().default('bsuid'),
  /** Normalized phone (`messages[].from`) when Meta sent one; it can be missing. */
  phone: text('phone'),
  /** WhatsApp profile name. */
  name: text('name'),
  /** Menu node the customer is on; null until the bot has replied once. */
  node: text('node'),
  answers: jsonb('answers').notNull().default({}),
  /** 'bot' | 'human'. In 'human' the bot stays quiet until `humanUntil`. */
  mode: text('mode').notNull().default('bot'),
  humanUntil: timestamp('human_until', { withTimezone: true }),
  /** Opens the 24-hour customer service window for session messages. */
  lastInboundAt: timestamp('last_inbound_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** When the bot last moved this session (the runner's idle clock); contact updates leave it. */
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Bot replies waiting to go out, one at a time per customer: Meta does not guarantee order, so
 * the next row is sent only once the previous one is delivered (or 8 s have passed).
 */
export const waOutbox = pgTable(
  'wa_outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id').notNull(),
    seq: integer('seq').notNull(),
    /** A WhatsAppMessageBody (apps/api/src/lib/whatsapp-messages.ts). */
    body: jsonb('body').notNull(),
    /** 'queued' | 'sent' | 'delivered' | 'failed' */
    status: text('status').notNull().default('queued'),
    messageId: text('message_id').unique(),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userStatusSeqIdx: index('wa_outbox_user_status_seq_idx').on(t.userId, t.status, t.seq),
    // The job's every-5 s "who has queued replies" poll; sent and delivered rows are the bulk.
    queuedIdx: index('wa_outbox_queued_idx').on(t.userId, t.seq).where(sql`status = 'queued'`),
  }),
);

/**
 * Bookings, enquiries and call-back requests, from the WhatsApp menu or the website form.
 * API-only (RLS on, no policy): `topic` and `answers` can describe a health concern.
 */
export const appointments = pgTable(
  'appointments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** 'appointment' | 'enquiry' | 'callback' */
    kind: text('kind').notNull(),
    /** 'whatsapp' | 'website' | 'chatbot' (the site's chat) */
    source: text('source').notNull(),
    /** 'new' → 'confirmed' → 'completed' | 'no_show' | 'cancelled' */
    status: text('status').notNull().default('new'),
    name: text('name'),
    phone: text('phone'),
    email: text('email'),
    waUserId: text('wa_user_id'),
    preferredDate: date('preferred_date'),
    location: text('location'),
    topic: text('topic'),
    heardFrom: text('heard_from'),
    answers: jsonb('answers'),
    /** The consent given with this request (consents.code); null for chat and WhatsApp bookings. consent (Keva-owned, see CONSENT.md) */
    consentCode: text('consent_code').references(() => consents.code, { onDelete: 'set null' }),
    confirmedFor: timestamp('confirmed_for', { withTimezone: true }),
    assignedTo: uuid('assigned_to').references(() => staffMembers.userId, { onDelete: 'set null' }),
    note: text('note'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    statusDateIdx: index('appointments_status_date_idx').on(t.status, t.preferredDate),
  }),
);

/**
 * Phones that replied STOP to WhatsApp updates. Keyed by phone, not customer, because most buyers
 * check out as guests and have no profile to flag. A START reply deletes the row. API-only (RLS on,
 * no policy). Order updates check it before every send.
 */
export const whatsappOptOuts = pgTable('whatsapp_opt_outs', {
  /** Normalized: digits with country code, no "+" (lib/phone.ts). */
  phone: text('phone').primaryKey(),
  optedOutAt: timestamp('opted_out_at', { withTimezone: true }).notNull().defaultNow(),
  /** Where the opt-out came from, e.g. 'whatsapp_keyword'. */
  source: text('source'),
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
    ratingRange: check('product_reviews_rating_range', sql`${t.rating} >= 1 AND ${t.rating} <= 5`),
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

// ---------- prescriptions ----------
/**
 * A customer's uploaded prescription, for products marked rx_required. The file lives in the
 * private `prescriptions` bucket and is only ever shown through short-lived signed URLs. This is
 * health data: never put its contents, file name or status in analytics, logs or message bodies.
 */
export const prescriptions = pgTable(
  'prescriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    /** Set once checkout attaches it to an order. */
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    storagePath: text('storage_path').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes'),
    status: prescriptionStatus('status').notNull().default('pending'),
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    /** Shown to the customer when rejected (e.g. "unreadable", "expired"). No clinical detail. */
    rejectionReason: text('rejection_reason'),
    /** Last day the approval may be used for a new order. */
    validUntil: date('valid_until'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userIdx: index('prescriptions_user_idx').on(t.userId, t.createdAt),
    statusIdx: index('prescriptions_status_idx').on(t.status),
  }),
);

// Blog tables (Keva-owned, see BLOG.md).
export * from './schema-blog';

// Yoga course tables: yoga (client module, see YOGA.md).
export * from './schema-yoga';

// Consultation payments: consultation (client module, see CONSULTATION.md).
export * from './schema-consultation';

// Franchise applications: franchise (client module, see FRANCHISE.md).
export * from './schema-franchise';
// consent (Keva-owned, see CONSENT.md)
export * from './schema-consent';
