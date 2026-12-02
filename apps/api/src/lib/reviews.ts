/**
 * Product review helpers — verified-purchase detection, public serialization and
 * rating aggregation. Kept out of the route file so the admin moderation endpoints
 * and the storefront endpoints serialize reviews identically.
 */
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';

/** Payment states that prove the customer actually paid for the goods. */
const PAID_STATES = ['paid', 'partially_refunded', 'refunded'] as const;

export interface ReviewSummary {
  average: number;
  count: number;
  /** Index 0 = 1★ … index 4 = 5★. */
  distribution: [number, number, number, number, number];
}

export const EMPTY_SUMMARY: ReviewSummary = {
  average: 0,
  count: 0,
  distribution: [0, 0, 0, 0, 0],
};

/**
 * True when this customer has an order containing any variant of this product that
 * reached a paid state. COD orders only count once collected (payment_status becomes
 * 'paid' on delivery), so "verified" always means money actually changed hands.
 * Refunded orders still count — they bought it and are entitled to say so.
 */
export async function hasPurchased(customerId: string, productId: string): Promise<boolean> {
  if (!db) return false;
  const rows = await db
    .select({ id: schema.orders.id })
    .from(schema.orders)
    .innerJoin(schema.orderItems, eq(schema.orderItems.orderId, schema.orders.id))
    .innerJoin(schema.variants, eq(schema.variants.id, schema.orderItems.variantId))
    .where(
      and(
        eq(schema.orders.customerId, customerId),
        eq(schema.variants.productId, productId),
        inArray(schema.orders.paymentStatus, [...PAID_STATES]),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Public display name: first name plus a last initial ("Rohan M."), matching how
 * reviewers are credited elsewhere on the storefront. Full names live in the row for
 * staff moderation but are never sent to the storefront.
 */
export function displayName(authorName: string | null): string {
  const parts = (authorName ?? '').trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return 'Anonymous';
  const last = parts.length > 1 ? parts[parts.length - 1] : undefined;
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

export interface PublicReview {
  id: string;
  rating: number;
  title: string | null;
  body: string | null;
  author: string;
  isVerifiedPurchase: boolean;
  staffReply: string | null;
  staffReplyAt: Date | null;
  createdAt: Date;
  /** Only ever true for the requesting customer's own review. */
  isMine: boolean;
  /** Present on the requester's own row so the PDP can show a moderation notice. */
  status?: string;
}

type ReviewRow = typeof schema.productReviews.$inferSelect;

export function serializeReview(row: ReviewRow, viewerId: string | null): PublicReview {
  const isMine = !!viewerId && row.customerId === viewerId;
  return {
    id: row.id,
    rating: row.rating,
    title: row.title,
    body: row.body,
    author: displayName(row.authorName),
    isVerifiedPurchase: row.isVerifiedPurchase,
    staffReply: row.staffReply,
    staffReplyAt: row.staffReplyAt,
    createdAt: row.createdAt,
    isMine,
    ...(isMine ? { status: row.status } : {}),
  };
}

/**
 * Aggregate approved ratings for one product. Computed in Postgres rather than by
 * pulling every review row, so a product with thousands of reviews still costs one
 * indexed scan.
 */
export async function summaryFor(productId: string): Promise<ReviewSummary> {
  if (!db) return EMPTY_SUMMARY;
  const rows = await db
    .select({ rating: schema.productReviews.rating, n: sql<number>`count(*)::int` })
    .from(schema.productReviews)
    .where(
      and(
        eq(schema.productReviews.productId, productId),
        eq(schema.productReviews.status, 'approved'),
      ),
    )
    .groupBy(schema.productReviews.rating);
  return summarize(rows);
}

/** Fold `{rating, n}` buckets into an average, total and 1–5 distribution. */
export function summarize(buckets: { rating: number; n: number }[]): ReviewSummary {
  const distribution: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let total = 0;
  let weighted = 0;
  for (const b of buckets) {
    const idx = b.rating - 1;
    if (idx < 0 || idx > 4) continue;
    distribution[idx] = (distribution[idx] ?? 0) + b.n;
    total += b.n;
    weighted += b.rating * b.n;
  }
  return {
    // One decimal is what the UI renders; rounding here keeps every consumer consistent.
    average: total ? Math.round((weighted / total) * 10) / 10 : 0,
    count: total,
    distribution,
  };
}
