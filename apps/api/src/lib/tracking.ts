/**
 * Carrier tracking sync. Without this, an order booked with a carrier sits at 'in_transit'
 * until a human notices it arrived — and for COD that also leaves the cash uncollected in our
 * books. The poller (started in index.ts) walks in-flight shipments on an interval; admin can
 * also force a single order via POST /v1/admin/orders/:id/tracking/sync.
 */
import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import { db, schema } from '@store/db';
import { carrierByName, trackableCarrierNames } from './carrier';
import { commitStock } from './inventory';
import { heldUnits, orderStockState } from './inventory-rules';
import { notifyOrderEventDetached } from './notifications';
import { mailDetached } from './emails/context';
import { sendOrderDelivered } from './emails/order-delivered';

type DeliveryStatus = (typeof schema.deliveryStatus.enumValues)[number];

/** Monotonic ranking — a late/stale carrier response must never walk an order backwards. */
const RANK: Record<DeliveryStatus, number> = {
  not_shipped: 0,
  in_transit: 1,
  out_for_delivery: 2,
  delivered: 3,
  rto: 3,
  failed: 3,
};

/** Moved to the Delhivery adapter; re-exported for existing imports. */
export { mapDelhiveryStatus } from './delhivery';

export interface SyncResult {
  outcome: 'not_found' | 'no_shipment' | 'no_data' | 'unchanged' | 'updated';
  deliveryStatus?: DeliveryStatus;
  carrierStatus?: string;
  waybill?: string;
}

/** Fetch the live carrier status for one order and apply it if it moves the order forward. */
export async function syncOrderTracking(
  orderId: string,
  opts: { actor?: string } = {},
): Promise<SyncResult> {
  if (!db) return { outcome: 'not_found' };
  const actor = opts.actor ?? 'system';

  const [order] = await db.select().from(schema.orders).where(eq(schema.orders.id, orderId)).limit(1);
  if (!order) return { outcome: 'not_found' };

  const [fulfillment] = await db
    .select()
    .from(schema.fulfillments)
    .where(and(eq(schema.fulfillments.orderId, order.id), isNotNull(schema.fulfillments.trackingNumber)))
    .limit(1);
  const carrier = carrierByName(fulfillment?.carrier);
  if (!fulfillment?.trackingNumber || !carrier) {
    return { outcome: 'no_shipment' };
  }

  const tracking = await carrier.track({
    waybill: fulfillment.trackingNumber,
    carrierRef: fulfillment.carrierRef,
  });
  if (!tracking) return { outcome: 'no_data', waybill: fulfillment.trackingNumber };

  const next = tracking.deliveryStatus;
  const current = order.deliveryStatus as DeliveryStatus;
  if (!next || RANK[next] <= RANK[current]) {
    return {
      outcome: 'unchanged',
      deliveryStatus: current,
      carrierStatus: tracking.status,
      waybill: fulfillment.trackingNumber,
    };
  }

  const applied = await db.transaction(async (tx) => {
    // Locked and re-read: the poller, a manual sync and "mark delivered" can race. Only the first
    // moves the order (and commits COD stock); the others find it already there and change nothing.
    const [locked] = await tx.select().from(schema.orders).where(eq(schema.orders.id, order.id)).for('update');
    if (!locked || RANK[next] <= RANK[locked.deliveryStatus as DeliveryStatus]) return false;
    // A cancelled order already gave its stock back: its parcel's scans are recorded, nothing else.
    const live = locked.status !== 'cancelled';
    const isCod = locked.paymentMethod === 'cod';
    if (next === 'delivered') {
      // Mirror the manual "mark delivered" transition (Backend §8.2): COD cash is collected on
      // handover, so a carrier-confirmed delivery settles payment and commits reserved stock.
      // Otherwise auto-sync would leave COD orders permanently unpaid in the books.
      if (live && isCod && orderStockState(locked.paymentStatus) === 'reserved') {
        const items = await tx
          .select()
          .from(schema.orderItems)
          .where(eq(schema.orderItems.orderId, order.id))
          .orderBy(asc(schema.orderItems.variantId), asc(schema.orderItems.id));
        for (const it of items) {
          // Only the units the line holds (a late payment may have left it short).
          // actor is a staff user id on a manual sync, 'system' on the poller (recorded as null).
          if (it.variantId && heldUnits(it) > 0) {
            await commitStock(tx, it.variantId, heldUnits(it), {
              referenceType: 'order',
              referenceId: order.id,
              orderItemId: it.id,
              actorUserId: actor,
            });
          }
        }
      }
      await tx
        .update(schema.orders)
        .set({
          deliveryStatus: 'delivered',
          ...(live ? { status: 'completed' as const, paymentStatus: isCod ? ('paid' as const) : locked.paymentStatus } : {}),
          updatedAt: new Date(),
        })
        .where(eq(schema.orders.id, order.id));
      await tx
        .update(schema.fulfillments)
        .set({ status: 'delivered', deliveredAt: new Date() })
        .where(eq(schema.fulfillments.id, fulfillment.id));
    } else {
      await tx
        .update(schema.orders)
        .set({ deliveryStatus: next, updatedAt: new Date() })
        .where(eq(schema.orders.id, order.id));
    }

    await tx.insert(schema.orderEvents).values({
      orderId: order.id,
      type: next === 'delivered' ? 'delivered' : `delivery_${next}`,
      message:
        next === 'delivered' && isCod && live
          ? `Delivered · cash collected (${carrier.name}: ${tracking.status})`
          : `${carrier.name}: ${tracking.status}`,
      actor,
      data: { waybill: fulfillment.trackingNumber, carrier: carrier.name, status: tracking.status, at: tracking.statusDateTime },
    });
    return true;
  });
  if (!applied) {
    return {
      outcome: 'unchanged',
      deliveryStatus: current,
      carrierStatus: tracking.status,
      waybill: fulfillment.trackingNumber,
    };
  }

  // RTO and failed deliveries stay silent — those need a human explaining what happens next,
  // not a template.
  if (next === 'out_for_delivery') {
    notifyOrderEventDetached(order.id, 'out_for_delivery');
  } else if (next === 'delivered') {
    notifyOrderEventDetached(order.id, 'order_delivered');
    mailDetached(() => sendOrderDelivered(order.id));
  }

  return {
    outcome: 'updated',
    deliveryStatus: next,
    carrierStatus: tracking.status,
    waybill: fulfillment.trackingNumber,
  };
}

/**
 * Reverse-leg sync: a return's waybill moves pickup_scheduled → in_transit → received as the
 * courier collects and delivers it back to us. Stops at 'received' — the refund stays a
 * deliberate staff action, and restocking needs a human to inspect the goods first.
 */
export async function syncReturnTracking(returnId: string): Promise<SyncResult> {
  if (!db) return { outcome: 'not_found' };
  const [ret] = await db
    .select()
    .from(schema.returnRequests)
    .where(eq(schema.returnRequests.id, returnId))
    .limit(1);
  if (!ret) return { outcome: 'not_found' };
  const carrier = carrierByName(ret.carrier);
  if (!ret.waybill || !carrier) return { outcome: 'no_shipment' };

  const tracking = await carrier.track({ waybill: ret.waybill, carrierRef: ret.carrierRef });
  if (!tracking) return { outcome: 'no_data', waybill: ret.waybill };

  const mapped = tracking.deliveryStatus;
  // On the reverse leg "delivered" means it reached our warehouse.
  const next =
    mapped === 'delivered'
      ? 'received'
      : mapped === 'in_transit' || mapped === 'out_for_delivery'
        ? 'in_transit'
        : null;
  if (!next || ret.status === next || ret.status === 'received' || ret.status === 'refunded') {
    return { outcome: 'unchanged', carrierStatus: tracking.status, waybill: ret.waybill };
  }

  await db.transaction(async (tx) => {
    await tx
      .update(schema.returnRequests)
      .set({
        status: next,
        pickedUpAt: next === 'in_transit' ? (ret.pickedUpAt ?? new Date()) : ret.pickedUpAt,
        receivedAt: next === 'received' ? new Date() : ret.receivedAt,
        updatedAt: new Date(),
      })
      .where(eq(schema.returnRequests.id, ret.id));
    await tx.insert(schema.orderEvents).values({
      orderId: ret.orderId,
      type: next === 'received' ? 'return_received' : 'return_in_transit',
      message:
        next === 'received'
          ? `Return delivered back to warehouse (${carrier.name}: ${tracking.status}) · awaiting inspection`
          : `Return picked up · ${carrier.name}: ${tracking.status}`,
      actor: 'system',
      data: { waybill: ret.waybill, status: tracking.status },
    });
  });

  return { outcome: 'updated', carrierStatus: tracking.status, waybill: ret.waybill };
}

interface Logger {
  info: (msg: string) => void;
  error: (err: unknown) => void;
}

/** One pass over every order still in flight with a configured carrier. Errors on one order don't stop the rest. */
export async function syncInFlightShipments(log?: Logger): Promise<{ checked: number; updated: number }> {
  if (!db || !trackableCarrierNames.length) return { checked: 0, updated: 0 };

  const rows = await db
    .select({ orderId: schema.orders.id })
    .from(schema.orders)
    .innerJoin(schema.fulfillments, eq(schema.fulfillments.orderId, schema.orders.id))
    .where(
      and(
        inArray(schema.orders.deliveryStatus, ['in_transit', 'out_for_delivery']),
        inArray(schema.fulfillments.carrier, trackableCarrierNames),
        isNotNull(schema.fulfillments.trackingNumber),
      ),
    )
    .limit(200);

  // Reverse legs in flight — same poll, so a return's journey back is tracked like the outbound.
  const returnRows = await db
    .select({ id: schema.returnRequests.id })
    .from(schema.returnRequests)
    .where(
      and(
        inArray(schema.returnRequests.status, ['pickup_scheduled', 'in_transit']),
        inArray(schema.returnRequests.carrier, trackableCarrierNames),
        isNotNull(schema.returnRequests.waybill),
      ),
    )
    .limit(200);

  let updated = 0;
  for (const row of rows) {
    try {
      const result = await syncOrderTracking(row.orderId);
      if (result.outcome === 'updated') updated += 1;
    } catch (err) {
      log?.error(err);
    }
    // Serial with a short gap — carriers rate-limit tracking, and this is a background job.
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  for (const row of returnRows) {
    try {
      const result = await syncReturnTracking(row.id);
      if (result.outcome === 'updated') updated += 1;
    } catch (err) {
      log?.error(err);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return { checked: rows.length + returnRows.length, updated };
}

/**
 * Start the background poller. No-op unless a carrier is configured, so local/dev setups without
 * credentials boot unchanged. Interval is CARRIER_TRACKING_SYNC_MINUTES (the older
 * DELHIVERY_TRACKING_SYNC_MINUTES is still read; default 30, 0 disables).
 */
export function startTrackingSync(log?: Logger): NodeJS.Timeout | null {
  if (!trackableCarrierNames.length || !db) return null;
  const minutes = Number(
    process.env.CARRIER_TRACKING_SYNC_MINUTES ?? process.env.DELHIVERY_TRACKING_SYNC_MINUTES ?? 30,
  );
  if (!Number.isFinite(minutes) || minutes <= 0) return null;

  const run = () => {
    syncInFlightShipments(log)
      .then(({ checked, updated }) => {
        if (checked) log?.info(`Carrier tracking sync: ${checked} checked, ${updated} updated`);
      })
      .catch((err) => log?.error(err));
  };

  const timer = setInterval(run, minutes * 60 * 1000);
  timer.unref?.(); // never hold the process open on this alone
  log?.info(`Carrier tracking sync (${trackableCarrierNames.join(', ')}) every ${minutes}m`);
  return timer;
}
