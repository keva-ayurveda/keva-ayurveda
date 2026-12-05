import { and, asc, eq, lt, sql } from 'drizzle-orm';
import { schema } from '@store/db';
import { expireCheckoutReservation, getInventorySettings, type DbTx } from '../lib/inventory';
import type { JobLogger } from './index';
import { startLockedInterval } from './locked-interval';

/**
 * BR-03: release stock reserved by checkouts left unpaid past settings.inventory.reservationMinutes
 * (default 15).
 *
 * How a reservation is represented: checkout (routes/checkout.ts) reserves each line
 * (available → committed) and creates the order with payment_status 'pending' — prepaid, and
 * COD with an online advance. It stays 'pending' until confirmOrderPaid (lib/orders.ts) commits
 * the stock, or a retry on the same cart voids it.
 *
 * What this job does: every minute it takes pending orders older than the window (oldest first,
 * 100 per run, `FOR UPDATE SKIP LOCKED`, skipping any whose payment is already authorized or
 * captured), and for each one, in its own savepoint: releases each line ('release' movements
 * referencing the order), sets the order cancelled / payment 'voided', fails the open payment
 * row and writes a 'reservation_expired' order event. The status change is the "released"
 * marker: only 'pending' orders are ever picked, by this job or by a checkout retry (which
 * locks them too), so a reservation is released at most once.
 *
 * The late-payment race: the gateway can still capture a payment for an order this job voided
 * (the customer had the payment page open). confirmOrderPaid sees 'voided' plus the
 * 'reservation_expired' event and takes the payment anyway: it reopens the order and reserves
 * the stock again; if stock ran out meanwhile it commits what it could reserve, stores the
 * missing units on each line (order_items.stock_short_qty) and records a 'stock_shortfall' order
 * event. The order is held from fulfilment until staff restock and reserve the units again
 * (POST /v1/admin/orders/:id/stock-shortfall/reserve) or cancel and refund it. It never takes
 * units from another order's reservation, and figures never go negative. Both sides hold the
 * order row lock, so the job and a payment cannot interleave.
 */
export async function expireUnpaidCheckouts(
  tx: DbTx,
  now: Date = new Date(),
): Promise<{ orders: number; units: number; failed: { orderId: string; error: unknown }[] }> {
  const settings = await getInventorySettings(tx);
  const minutes = settings.reservationMinutes;
  const cutoff = new Date(now.getTime() - minutes * 60_000);
  const due = await tx
    .select({ id: schema.orders.id })
    .from(schema.orders)
    .where(
      and(
        eq(schema.orders.paymentStatus, 'pending'),
        lt(schema.orders.createdAt, cutoff),
        sql`not exists (select 1 from ${schema.payments} p where p.order_id = ${schema.orders.id} and p.status in ('authorized', 'captured'))`,
      ),
    )
    .orderBy(asc(schema.orders.createdAt))
    .limit(100)
    .for('update', { skipLocked: true });

  let orders = 0;
  let units = 0;
  const failed: { orderId: string; error: unknown }[] = [];
  for (const { id } of due) {
    // A savepoint per order: one that fails is rolled back and reported, the rest still expire.
    try {
      units += await tx.transaction((sp) => expireCheckoutReservation(sp, id, minutes));
      orders += 1;
    } catch (error) {
      failed.push({ orderId: id, error });
    }
  }
  return { orders, units, failed };
}

export function startReservationExpiry(log: JobLogger): void {
  startLockedInterval({
    name: 'jobs:reservation-expiry',
    everyMs: 60_000,
    initialDelayMs: 30_000,
    log,
    work: async (tx) => {
      const { orders, units, failed } = await expireUnpaidCheckouts(tx);
      for (const f of failed) log.error({ msg: 'reservation expiry failed', orderId: f.orderId, err: f.error });
      return orders ? `Reservation expiry: ${orders} unpaid checkout(s) voided, ${units} unit(s) released` : null;
    },
  });
}
