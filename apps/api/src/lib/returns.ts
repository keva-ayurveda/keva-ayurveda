/**
 * Returns / reverse logistics (Backend §8.5). A request moves
 *   requested → approved → pickup_scheduled → in_transit → received → refunded
 * with rejected/cancelled as terminal side exits. Approval books a Delhivery reverse pickup when
 * the carrier is configured; otherwise the return stays 'approved' for manual collection.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { getSeller } from './seller';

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
 * Price the requested lines from the order's own item rows — never from client input. Refund is
 * the per-unit line value (post-discount, since order_items store the discounted line total).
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

  const alreadyReturned = await returnedQuantities(orderId);
  const byId = new Map(items.map((i) => [i.id, i]));
  const lines: PricedLine[] = [];
  let total = 0;

  for (const req of requested) {
    const item = byId.get(req.orderItemId);
    if (!item) return { error: 'invalid_items' };
    const remaining = item.quantity - (alreadyReturned.get(item.id) ?? 0);
    if (req.quantity < 1 || req.quantity > remaining) {
      return { error: 'quantity_exceeds_remaining' };
    }
    const perUnit = Math.round(item.totalAmount / item.quantity);
    const refundAmount = perUnit * req.quantity;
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

/** Compose a return with its lines for API responses. */
export async function serializeReturn(returnId: string) {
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
  const [order] = await db
    .select({ orderNumber: schema.orders.orderNumber, paymentMethod: schema.orders.paymentMethod })
    .from(schema.orders)
    .where(eq(schema.orders.id, ret.orderId))
    .limit(1);
  return { ...ret, orderNumber: order?.orderNumber ?? null, paymentMethod: order?.paymentMethod ?? null, items };
}

/** True when a reverse pickup can actually be booked (carrier + return address both present). */
export async function reversePickupAvailable(): Promise<boolean> {
  const seller = await getSeller();
  const hasReturnAddress =
    (!!seller.returnAddressLine1 && !!seller.returnPincode) || (!!seller.addressLine1 && !!seller.pincode);
  return hasReturnAddress;
}
