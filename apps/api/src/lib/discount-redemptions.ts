/**
 * Discount usage accounting. `discounts.usage_limit` and `usage_limit_per_customer` only mean
 * something if every committed order that used a discount is counted, exactly once, in the same
 * transaction that commits the order — otherwise a limited code is unlimited in practice.
 *
 * "Committed" is the moment the sale becomes real: confirmOrderPaid's pending → paid/cod_pending
 * transition, or a no-advance COD order being placed at checkout. Pricing reads the counts to
 * hide an exhausted code early, but that read is cached and racy; the conditional UPDATE here is
 * the authoritative check.
 */
import { and, eq, ne, or, sql, type SQL } from 'drizzle-orm';
import { db, schema } from '@store/db';

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor = Tx | typeof db;

export interface RedemptionCustomer {
  customerId?: string | null;
  email?: string | null;
}

export type RedemptionLimit = 'usage_limit_reached' | 'customer_limit_reached';

/** Same normalisation everywhere, so "A@x.com " and "a@x.com" are one customer. */
export function normalizeRedemptionEmail(email: string | null | undefined): string | null {
  const e = email?.trim().toLowerCase();
  return e ? e : null;
}

/**
 * How many times this customer has already redeemed the discount — matched by profile id or by
 * email, so signing out doesn't reset the count. Returns 0 when no identity is known.
 */
export async function countCustomerRedemptions(
  executor: Executor,
  discountId: string,
  customer: RedemptionCustomer,
  excludeOrderId?: string,
): Promise<number> {
  const email = normalizeRedemptionEmail(customer.email);
  const who: SQL[] = [];
  if (customer.customerId) who.push(eq(schema.discountRedemptions.customerId, customer.customerId));
  if (email) who.push(eq(schema.discountRedemptions.email, email));
  if (!who.length) return 0;
  const [row] = await executor
    .select({ n: sql<number>`count(*)::int` })
    .from(schema.discountRedemptions)
    .where(
      and(
        eq(schema.discountRedemptions.discountId, discountId),
        or(...who),
        excludeOrderId ? ne(schema.discountRedemptions.orderId, excludeOrderId) : undefined,
      ),
    );
  return Number(row?.n ?? 0);
}

/**
 * Read-only availability check, used at checkout before a payment is taken so a customer isn't
 * sent to Razorpay with a code that can no longer be honoured. Not a reservation: the count is
 * only consumed by `redeemDiscount` when the order commits.
 */
export async function checkDiscountAvailable(
  tx: Tx,
  discountId: string,
  customer: RedemptionCustomer,
): Promise<RedemptionLimit | null> {
  const [d] = await tx
    .select({
      usageLimit: schema.discounts.usageLimit,
      usedCount: schema.discounts.usedCount,
      usageLimitPerCustomer: schema.discounts.usageLimitPerCustomer,
    })
    .from(schema.discounts)
    .where(eq(schema.discounts.id, discountId))
    .limit(1);
  if (!d) return null;
  if (d.usageLimit != null && d.usedCount >= d.usageLimit) return 'usage_limit_reached';
  if (d.usageLimitPerCustomer != null) {
    const used = await countCustomerRedemptions(tx, discountId, customer);
    if (used >= d.usageLimitPerCustomer) return 'customer_limit_reached';
  }
  return null;
}

/**
 * Count one use of a discount against an order, inside the caller's transaction.
 *
 * `enforce: true` (no money taken yet — COD placed without an advance): returns the limit that
 * was hit and leaves it to the caller to throw, rolling back the increment with the order.
 *
 * `enforce: false` (payment already captured): the customer has paid for this order at the
 * discounted price, so refusing to confirm it would be worse than overshooting the limit. The
 * use is still recorded and counted — the numbers stay true — and the limit that was exceeded is
 * returned so the caller can flag the order for staff.
 *
 * Idempotent per order: a second call for the same order is a no-op returning null.
 */
export async function redeemDiscount(
  tx: Tx,
  input: { discountId: string; orderId: string } & RedemptionCustomer,
  opts: { enforce: boolean },
): Promise<RedemptionLimit | null> {
  const [existing] = await tx
    .select({ id: schema.discountRedemptions.id })
    .from(schema.discountRedemptions)
    .where(eq(schema.discountRedemptions.orderId, input.orderId))
    .limit(1);
  if (existing) return null;

  // Conditional increment: the WHERE clause is the global limit, and the row lock it takes
  // serialises concurrent redemptions of the same discount, so the per-customer count below
  // (a fresh snapshot under READ COMMITTED) sees every redemption committed before ours.
  const bumped = await tx
    .update(schema.discounts)
    .set({ usedCount: sql`${schema.discounts.usedCount} + 1` })
    .where(
      and(
        eq(schema.discounts.id, input.discountId),
        sql`(${schema.discounts.usageLimit} is null or ${schema.discounts.usedCount} < ${schema.discounts.usageLimit})`,
      ),
    )
    .returning({ usageLimitPerCustomer: schema.discounts.usageLimitPerCustomer });

  let exceeded: RedemptionLimit | null = null;
  let perCustomerLimit: number | null;
  if (bumped.length) {
    perCustomerLimit = bumped[0]!.usageLimitPerCustomer;
  } else {
    const [d] = await tx
      .select({ usageLimitPerCustomer: schema.discounts.usageLimitPerCustomer })
      .from(schema.discounts)
      .where(eq(schema.discounts.id, input.discountId))
      .limit(1);
    // Discount deleted since the order was priced: nothing left to count against.
    if (!d) return null;
    exceeded = 'usage_limit_reached';
    if (opts.enforce) return exceeded;
    await tx
      .update(schema.discounts)
      .set({ usedCount: sql`${schema.discounts.usedCount} + 1` })
      .where(eq(schema.discounts.id, input.discountId));
    perCustomerLimit = d.usageLimitPerCustomer;
  }

  if (perCustomerLimit != null) {
    const used = await countCustomerRedemptions(tx, input.discountId, input, input.orderId);
    if (used >= perCustomerLimit) {
      exceeded = exceeded ?? 'customer_limit_reached';
      if (opts.enforce) return exceeded;
    }
  }

  await tx.insert(schema.discountRedemptions).values({
    discountId: input.discountId,
    orderId: input.orderId,
    customerId: input.customerId ?? null,
    email: normalizeRedemptionEmail(input.email),
  });
  return exceeded;
}

/** Thrown inside a checkout transaction to roll it back when a discount can't be honoured. */
export class DiscountUnavailableError extends Error {
  constructor(public readonly reason: RedemptionLimit) {
    super(reason);
  }
}
