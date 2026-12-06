/**
 * Returns / reverse logistics (Backend §8.5). A request moves
 *   requested → approved → pickup_scheduled → in_transit → received → refunded
 * with rejected/cancelled as terminal side exits. Approval books a reverse pickup with the store's carrier when
 * the carrier is configured; otherwise the return stays 'approved' for manual collection.
 */
import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { exclusiveTax, taxAddedToTotal } from '@store/core';
import { heldUnits } from './inventory-rules';
import { getSeller } from './seller';
import { supabaseAdmin } from './supabase';

export const RETURN_REASONS = [
  'size_fit',
  'damaged',
  'wrong_item',
  'not_as_described',
  'quality',
  'changed_mind',
  'other',
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

/** Reasons that are our fault — the customer shouldn't eat the return shipping on these. */
export const SELLER_FAULT_REASONS: ReturnReason[] = ['damaged', 'wrong_item', 'not_as_described', 'quality'];

export interface ReturnsConfig {
  enabled: boolean;
  windowDays: number;
}

export const DEFAULT_RETURNS_CONFIG: ReturnsConfig = { enabled: true, windowDays: 7 };

export async function getReturnsConfig(): Promise<ReturnsConfig> {
  if (!db) return DEFAULT_RETURNS_CONFIG;
  const [row] = await db.select().from(schema.settings).where(eq(schema.settings.key, 'returns')).limit(1);
  return { ...DEFAULT_RETURNS_CONFIG, ...((row?.value as Partial<ReturnsConfig>) ?? {}) };
}

type OrderRow = typeof schema.orders.$inferSelect;

export type EligibilityFailure =
  | 'returns_disabled'
  | 'not_delivered'
  | 'window_expired'
  | 'order_cancelled'
  | 'already_returned';

export interface Eligibility {
  eligible: boolean;
  reason?: EligibilityFailure;
  /** ISO date the window closes, for messaging on the storefront. */
  windowClosesAt?: string | null;
  deliveredAt?: string | null;
}

/**
 * A return is allowed on a delivered, non-cancelled order inside the window measured from actual
 * delivery. If we never recorded a delivery timestamp we fall back to the order's updatedAt so a
 * missing carrier scan doesn't silently deny an otherwise valid return.
 */
export async function checkEligibility(order: OrderRow): Promise<Eligibility> {
  const config = await getReturnsConfig();
  if (!config.enabled) return { eligible: false, reason: 'returns_disabled' };
  if (order.status === 'cancelled') return { eligible: false, reason: 'order_cancelled' };
  if (order.deliveryStatus !== 'delivered') return { eligible: false, reason: 'not_delivered' };

  let deliveredAt: Date | null = null;
  if (db) {
    const [f] = await db
      .select()
      .from(schema.fulfillments)
      .where(eq(schema.fulfillments.orderId, order.id))
      .limit(1);
    deliveredAt = f?.deliveredAt ?? null;
  }
  const base = deliveredAt ?? order.updatedAt;
  const closesAt = new Date(base.getTime() + config.windowDays * 24 * 60 * 60 * 1000);
  if (Date.now() > closesAt.getTime()) {
    return {
      eligible: false,
      reason: 'window_expired',
      windowClosesAt: closesAt.toISOString(),
      deliveredAt: deliveredAt?.toISOString() ?? null,
    };
  }
  return {
    eligible: true,
    windowClosesAt: closesAt.toISOString(),
    deliveredAt: deliveredAt?.toISOString() ?? null,
  };
}

/** Units per order item already tied up in a non-rejected return, so we never over-return a line. */
export async function returnedQuantities(orderId: string): Promise<Map<string, number>> {
  const used = new Map<string, number>();
  if (!db) return used;
  const rows = await db
    .select({
      orderItemId: schema.returnItems.orderItemId,
      quantity: schema.returnItems.quantity,
      status: schema.returnRequests.status,
    })
    .from(schema.returnItems)
    .innerJoin(schema.returnRequests, eq(schema.returnItems.returnId, schema.returnRequests.id))
    .where(eq(schema.returnRequests.orderId, orderId));
  for (const r of rows) {
    if (r.status === 'rejected' || r.status === 'cancelled') continue;
    used.set(r.orderItemId, (used.get(r.orderItemId) ?? 0) + r.quantity);
  }
  return used;
}

export interface RequestedLine {
  orderItemId: string;
  quantity: number;
}

export interface PricedLine extends RequestedLine {
  variantId: string | null;
  refundAmount: number;
  productTitle: string;
}

/**
 * What returning `quantity` units of one order line refunds, in paise. The line's value is its
 * price × quantity (order_items.total_amount, before discount) less its share of the order
 * discount (discount_amount), plus its GST when the order added GST on top of prices (exclusive;
 * inclusive prices already contain it). Shipping is not refunded, so neither is the GST on the
 * line's shipping share: the GST added back is the line's goods GST, at its snapshot rate.
 *
 * Spread per unit in whole paise: every unit refunds the floor, and the line's last unit also
 * takes the remainder, so returning all of a line (in one return or several) refunds exactly
 * what was charged for its goods. `alreadyReturned` is the units of the line in earlier returns.
 */
export function returnLineRefund(
  line: { quantity: number; totalAmount: number; discountAmount: number; taxAmount: number; taxRateBps: number | null },
  opts: { taxAdded: boolean; alreadyReturned: number; quantity: number },
): number {
  if (line.quantity <= 0) return 0;
  const goods = Math.max(0, line.totalAmount - line.discountAmount);
  const tax = !opts.taxAdded
    ? 0
    : line.taxRateBps == null
      ? line.taxAmount
      : Math.min(line.taxAmount, exclusiveTax(goods, line.taxRateBps));
  const value = goods + tax;
  const perUnit = Math.floor(value / line.quantity);
  const before = Math.max(0, opts.alreadyReturned);
  const units = Math.max(0, Math.min(opts.quantity, line.quantity - before));
  const remainder = before + units === line.quantity && units > 0 ? value - perUnit * line.quantity : 0;
  return perUnit * units + remainder;
}

/**
 * Price the requested lines from the order's own rows — never from client input (returnLineRefund).
 * A line can be returned up to the units it actually held in stock (heldUnits), less earlier returns.
 */
export async function priceReturnLines(
  orderId: string,
  requested: RequestedLine[],
): Promise<{ lines: PricedLine[]; total: number } | { error: string }> {
  if (!db) return { error: 'database not configured' };
  if (!requested.length) return { error: 'no_items' };

  const ids = requested.map((r) => r.orderItemId);
  const items = await db
    .select()
    .from(schema.orderItems)
    .where(and(eq(schema.orderItems.orderId, orderId), inArray(schema.orderItems.id, ids)));
  if (items.length !== new Set(ids).size) return { error: 'invalid_items' };

  const [order] = await db
    .select({
      subtotalAmount: schema.orders.subtotalAmount,
      discountAmount: schema.orders.discountAmount,
      shippingAmount: schema.orders.shippingAmount,
      taxAmount: schema.orders.taxAmount,
      totalAmount: schema.orders.totalAmount,
    })
    .from(schema.orders)
    .where(eq(schema.orders.id, orderId))
    .limit(1);
  if (!order) return { error: 'invalid_items' };
  const taxAdded = taxAddedToTotal(order);

  const alreadyReturned = await returnedQuantities(orderId);
  const byId = new Map(items.map((i) => [i.id, i]));
  const lines: PricedLine[] = [];
  let total = 0;

  for (const req of requested) {
    const item = byId.get(req.orderItemId);
    if (!item) return { error: 'invalid_items' };
    const before = alreadyReturned.get(item.id) ?? 0;
    const remaining = heldUnits(item) - before;
    if (req.quantity < 1 || req.quantity > remaining) {
      return { error: 'quantity_exceeds_remaining' };
    }
    const refundAmount = returnLineRefund(item, { taxAdded, alreadyReturned: before, quantity: req.quantity });
    // A line named twice in one request counts its first units as returned already.
    alreadyReturned.set(item.id, before + req.quantity);
    total += refundAmount;
    lines.push({
      orderItemId: item.id,
      quantity: req.quantity,
      variantId: item.variantId,
      refundAmount,
      productTitle: item.productTitle,
    });
  }
  return { lines, total };
}

// ---------- photos (COM-08, docs/store-operations.md §6) ----------
// Two steps, so a file never passes through the API: the server picks the path and signs an
// upload URL (routes/orders.ts), the browser uploads straight to the private bucket, then the
// return request lists the paths. Paths are only accepted in the caller's own folder for that
// order, and each file is checked in storage before the return is saved. Staff and the customer
// view photos through short-lived signed URLs; nothing here logs a path.

/** Private bucket, created in packages/db/sql/02_storage.sql. */
export const RETURN_PHOTO_BUCKET = 'return-photos';
export const MAX_RETURN_PHOTOS = 5;
/** Mirrors the bucket's own limit. */
export const RETURN_PHOTO_MAX_BYTES = 8 * 1024 * 1024;
/** Signed view links live this long (seconds). */
export const RETURN_PHOTO_VIEW_SECONDS = 300;

/** Accepted types (the bucket's allowed list) and the extension the server gives each. */
export const RETURN_PHOTO_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
} as const;
export type ReturnPhotoMimeType = keyof typeof RETURN_PHOTO_TYPES;
export const RETURN_PHOTO_MIME_TYPES = Object.keys(RETURN_PHOTO_TYPES) as [
  ReturnPhotoMimeType,
  ...ReturnPhotoMimeType[],
];

/** Server-chosen path for one photo: `<userId>/<orderId>/<uuid>.<ext>`. */
export function newReturnPhotoPath(userId: string, orderId: string, mimeType: ReturnPhotoMimeType): string {
  return `${userId.toLowerCase()}/${orderId.toLowerCase()}/${randomUUID()}.${RETURN_PHOTO_TYPES[mimeType]}`;
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const PHOTO_PATH_RE = new RegExp(`^(${UUID})/(${UUID})/${UUID}\\.(jpg|png|webp|heic)$`);

/**
 * The file type a photo path must hold, or null when it is not a path this server could have
 * issued to `userId` for `orderId` (another customer's folder, another order, a traversal, an
 * unknown extension).
 */
export function photoTypeForOwnPath(userId: string, orderId: string, path: string): ReturnPhotoMimeType | null {
  const m = PHOTO_PATH_RE.exec(path);
  if (!m || m[1] !== userId.toLowerCase() || m[2] !== orderId.toLowerCase()) return null;
  const hit = (Object.entries(RETURN_PHOTO_TYPES) as [ReturnPhotoMimeType, string][]).find(([, ext]) => ext === m[3]);
  return hit ? hit[0] : null;
}

export type ReturnPhotoError =
  | 'invalid_photo'
  | 'photo_missing'
  | 'photo_too_large'
  | 'photo_type_mismatch'
  | 'storage_unavailable';

/**
 * Check the photos a customer lists on a return: each is in their folder for this order, is in
 * storage, and holds what its name says within the size limit. Null when all pass. The bucket
 * enforces type and size too; this second check also catches a declared type that does not
 * match the extension we issued.
 */
export async function verifyReturnPhotos(
  userId: string,
  orderId: string,
  paths: string[],
): Promise<ReturnPhotoError | null> {
  if (!paths.length) return null;
  const expected = paths.map((p) => photoTypeForOwnPath(userId, orderId, p));
  if (expected.some((t) => t === null)) return 'invalid_photo';
  if (!supabaseAdmin) return 'storage_unavailable';
  const bucket = supabaseAdmin.storage.from(RETURN_PHOTO_BUCKET);
  const infos = await Promise.all(paths.map((p) => bucket.info(p)));
  for (const [i, { data, error }] of infos.entries()) {
    if (error || !data) return 'photo_missing';
    const size = data.size ?? 0;
    const type = (data.contentType ?? '').split(';')[0]!.trim().toLowerCase();
    if (size <= 0) return 'photo_missing';
    if (size > RETURN_PHOTO_MAX_BYTES) return 'photo_too_large';
    if (type !== expected[i]) return 'photo_type_mismatch';
  }
  return null;
}

export interface ReturnPhotoLink {
  path: string;
  /** Signed view URL, valid RETURN_PHOTO_VIEW_SECONDS; null when it could not be signed. */
  url: string | null;
}

/**
 * Short-lived view links for a return's photos. With `owner` (the customer view) only photos in
 * that customer's folder are included; staff get every photo.
 */
export async function signReturnPhotos(paths: string[], owner?: string): Promise<ReturnPhotoLink[]> {
  const visible = owner ? paths.filter((p) => p.startsWith(`${owner.toLowerCase()}/`)) : paths;
  if (!visible.length) return [];
  if (!supabaseAdmin) return visible.map((path) => ({ path, url: null }));
  const { data, error } = await supabaseAdmin.storage
    .from(RETURN_PHOTO_BUCKET)
    .createSignedUrls(visible, RETURN_PHOTO_VIEW_SECONDS);
  if (error || !data) return visible.map((path) => ({ path, url: null }));
  const byPath = new Map(data.map((d) => [d.path, d.error ? null : d.signedUrl]));
  return visible.map((path) => ({ path, url: byPath.get(path) ?? null }));
}

/**
 * Compose a return with its lines for API responses. `photoOwner` is set for the customer view:
 * only that customer's photos are signed. Staff views sign every photo.
 */
export async function serializeReturn(returnId: string, opts: { photoOwner?: string } = {}) {
  if (!db) return null;
  const [ret] = await db
    .select()
    .from(schema.returnRequests)
    .where(eq(schema.returnRequests.id, returnId))
    .limit(1);
  if (!ret) return null;
  const items = await db
    .select({
      id: schema.returnItems.id,
      orderItemId: schema.returnItems.orderItemId,
      variantId: schema.returnItems.variantId,
      quantity: schema.returnItems.quantity,
      refundAmount: schema.returnItems.refundAmount,
      restocked: schema.returnItems.restocked,
      productTitle: schema.orderItems.productTitle,
      variantTitle: schema.orderItems.variantTitle,
      sku: schema.orderItems.sku,
      imageUrl: schema.orderItems.imageUrl,
    })
    .from(schema.returnItems)
    .innerJoin(schema.orderItems, eq(schema.returnItems.orderItemId, schema.orderItems.id))
    .where(eq(schema.returnItems.returnId, ret.id));
  const [[order], photoUrls] = await Promise.all([
    db
      .select({ orderNumber: schema.orders.orderNumber, paymentMethod: schema.orders.paymentMethod })
      .from(schema.orders)
      .where(eq(schema.orders.id, ret.orderId))
      .limit(1),
    signReturnPhotos(ret.photos ?? [], opts.photoOwner),
  ]);
  const photos = opts.photoOwner ? photoUrls.map((p) => p.path) : (ret.photos ?? []);
  return {
    ...ret,
    photos,
    photoUrls,
    orderNumber: order?.orderNumber ?? null,
    paymentMethod: order?.paymentMethod ?? null,
    items,
  };
}

/** True when a reverse pickup can actually be booked (carrier + return address both present). */
export async function reversePickupAvailable(): Promise<boolean> {
  const seller = await getSeller();
  const hasReturnAddress =
    (!!seller.returnAddressLine1 && !!seller.returnPincode) || (!!seller.addressLine1 && !!seller.pincode);
  return hasReturnAddress;
}
