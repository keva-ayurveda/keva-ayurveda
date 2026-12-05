/**
 * Transactional stock movements (Backend §10, docs/store-operations.md §1). The ONLY writer of
 * inventory_levels, inventory_batches, inventory_movements and order_item_allocations.
 *
 * Every function runs INSIDE the caller's `db.transaction(...)`, so its `SELECT … FOR UPDATE`
 * row locks hold until the caller commits: no two orders can take the last unit twice. Every
 * change to a figure writes one inventory_movements row with the signed delta of each figure
 * (kind table in the contract), so replaying a variant's movements reproduces its levels.
 *
 * Lock order, everywhere: the variant row (key share, or update when batch tracking is
 * toggled) → its inventory_levels rows by location id → its lots by id. Keeping one order is
 * what stops two transfers (or a transfer and a sale) deadlocking each other.
 *
 * Per-lot unavailable units (damaged, expired) are not a column: they are the sum of
 * delta_unavailable over the lot's movements, read under the level lock.
 */
import { randomUUID } from 'node:crypto';
import { and, asc, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import { db, schema } from '@store/db';
import {
  InventoryError,
  applyDeltas,
  countDeltas,
  deltaProblem,
  fefoCapacity,
  heldUnits,
  kindDeltas,
  lotDatesMatch,
  lotInputError,
  lotTier,
  movementQuantity,
  parseInventorySettings,
  planAll,
  planFefo,
  planReturnLots,
  planTakes,
  productFormDelta,
  reservableAt,
  shortfallOf,
  storeDate,
  type FefoLot,
  type InventorySettings,
  type MovementKind,
  type ShortfallLine,
  type StockDeltas,
} from './inventory-rules';
import { prescriptionHold } from './prescriptions';

export { InventoryError } from './inventory-rules';
export type { InventoryErrorCode, InventorySettings, MovementKind } from './inventory-rules';

export type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];
/** Anything that can run a select: the db or a transaction. */
type Reader = Pick<DbTx, 'select'>;

/** Why a stock change happened, recorded on its movement row(s). */
export interface MovementContext {
  /** 'order' | 'cart' | 'return' | 'manual' | 'receipt' | 'transfer' | 'count' | 'import' | 'system'. */
  referenceType?: string | null;
  referenceId?: string | null;
  /** Staff user for manual changes; null for checkout, webhooks and jobs. */
  actorUserId?: string | null;
  reason?: string | null;
  note?: string | null;
  /** The order line a commit is for (FEFO allocations) or a return restocks (back into its lots). */
  orderItemId?: string | null;
  /** Where restocked / product-form stock goes; defaults to the default location. */
  locationId?: string | null;
}

type LevelRow = typeof schema.inventoryLevels.$inferSelect;
type LotRow = typeof schema.inventoryBatches.$inferSelect;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v: string | null | undefined) => (v && UUID_RE.test(v) ? v : null);

// ---------- settings ----------

/** `settings.inventory` merged over the contract defaults. */
export async function getInventorySettings(ex: Reader): Promise<InventorySettings> {
  const [row] = await ex
    .select({ value: schema.settings.value })
    .from(schema.settings)
    .where(eq(schema.settings.key, 'inventory'))
    .limit(1);
  return parseInventorySettings(row?.value);
}

// ---------- reads and locks ----------

/** The active default location (or the oldest active one), or null if the store has none. */
export async function defaultLocationId(ex: Reader): Promise<string | null> {
  const [loc] = await ex
    .select({ id: schema.locations.id })
    .from(schema.locations)
    .where(eq(schema.locations.isActive, true))
    .orderBy(desc(schema.locations.isDefault), asc(schema.locations.createdAt), asc(schema.locations.id))
    .limit(1);
  return loc?.id ?? null;
}

async function variantFor(tx: DbTx, variantId: string, strength: 'key share' | 'update' = 'key share') {
  const [v] = await tx
    .select({ id: schema.variants.id, trackBatches: schema.variants.trackBatches })
    .from(schema.variants)
    .where(eq(schema.variants.id, variantId))
    .for(strength);
  if (!v) throw new InventoryError('variant_not_found', { variantId });
  return v;
}

async function locationFor(tx: DbTx, locationId: string) {
  const [loc] = await tx
    .select({ id: schema.locations.id, isActive: schema.locations.isActive, isDefault: schema.locations.isDefault })
    .from(schema.locations)
    .where(eq(schema.locations.id, locationId))
    .limit(1);
  if (!loc) throw new InventoryError('location_not_found', { locationId });
  return loc;
}

async function locationsById(tx: DbTx, ids: string[]) {
  if (!ids.length) return new Map<string, { isActive: boolean; isDefault: boolean }>();
  const rows = await tx
    .select({ id: schema.locations.id, isActive: schema.locations.isActive, isDefault: schema.locations.isDefault })
    .from(schema.locations)
    .where(inArray(schema.locations.id, ids));
  return new Map(rows.map((r) => [r.id, r]));
}

/** Every level of a variant, locked, in location-id order. */
async function lockVariantLevels(tx: DbTx, variantId: string): Promise<LevelRow[]> {
  return tx
    .select()
    .from(schema.inventoryLevels)
    .where(eq(schema.inventoryLevels.variantId, variantId))
    .orderBy(asc(schema.inventoryLevels.locationId))
    .for('update');
}

/** The level at one location, created at zero if missing, locked. */
async function lockLevelAt(tx: DbTx, variantId: string, locationId: string): Promise<LevelRow> {
  await tx
    .insert(schema.inventoryLevels)
    .values({ variantId, locationId })
    .onConflictDoNothing({ target: [schema.inventoryLevels.variantId, schema.inventoryLevels.locationId] });
  const [level] = await tx
    .select()
    .from(schema.inventoryLevels)
    .where(and(eq(schema.inventoryLevels.variantId, variantId), eq(schema.inventoryLevels.locationId, locationId)))
    .for('update');
  if (!level) throw new Error('inventory level missing after upsert');
  return level;
}

/** Selling order: the default location first, then by location id. */
function sellingOrder(levels: LevelRow[], locs: Map<string, { isDefault: boolean }>): LevelRow[] {
  return [...levels].sort((a, b) => {
    const da = locs.get(a.locationId)?.isDefault ? 0 : 1;
    const dbb = locs.get(b.locationId)?.isDefault ? 0 : 1;
    if (da !== dbb) return da - dbb;
    return a.locationId < b.locationId ? -1 : a.locationId > b.locationId ? 1 : 0;
  });
}

async function lotsAt(tx: DbTx, variantId: string, locationId: string, lock: boolean): Promise<LotRow[]> {
  const q = tx
    .select()
    .from(schema.inventoryBatches)
    .where(and(eq(schema.inventoryBatches.variantId, variantId), eq(schema.inventoryBatches.locationId, locationId)))
    .orderBy(asc(schema.inventoryBatches.id));
  return lock ? q.for('update') : q;
}

async function lockLot(tx: DbTx, batchId: string): Promise<LotRow> {
  const [lot] = await tx.select().from(schema.inventoryBatches).where(eq(schema.inventoryBatches.id, batchId)).for('update');
  if (!lot) throw new InventoryError('batch_not_found', { batchId });
  return lot;
}

/** Damaged/expired units held in each lot: the sum of delta_unavailable of its movements. */
export async function lotUnavailableUnits(ex: Reader, lotIds: string[]): Promise<Map<string, number>> {
  if (!lotIds.length) return new Map();
  const rows = await ex
    .select({
      batchId: schema.inventoryMovements.batchId,
      units: sql<number>`coalesce(sum(${schema.inventoryMovements.deltaUnavailable}), 0)::int`,
    })
    .from(schema.inventoryMovements)
    .where(inArray(schema.inventoryMovements.batchId, lotIds))
    .groupBy(schema.inventoryMovements.batchId);
  return new Map(rows.filter((r) => r.batchId).map((r) => [r.batchId!, Number(r.units)]));
}

function asFefo(lots: LotRow[], unavailable: Map<string, number>): FefoLot[] {
  return lots.map((l) => ({
    id: l.id,
    expiryDate: l.expiryDate,
    expiredAt: l.expiredAt,
    receivedAt: l.receivedAt,
    sellable: l.quantity - (unavailable.get(l.id) ?? 0),
  }));
}

// ---------- writes ----------

async function applyToLevel(tx: DbTx, level: LevelRow, d: StockDeltas): Promise<LevelRow> {
  const problem = deltaProblem(level, d);
  if (problem) {
    throw new InventoryError(problem, {
      variantId: level.variantId,
      locationId: level.locationId,
      onHand: level.onHand,
      available: level.available,
      committed: level.committed,
      unavailable: level.unavailable,
    });
  }
  const next = applyDeltas(level, d);
  const updatedAt = new Date();
  await tx
    .update(schema.inventoryLevels)
    .set({ ...next, updatedAt })
    .where(eq(schema.inventoryLevels.id, level.id));
  return { ...level, ...next, updatedAt };
}

async function applyToLot(tx: DbTx, lot: LotRow, delta: number): Promise<LotRow> {
  if (delta === 0) return lot;
  const quantity = lot.quantity + delta;
  if (quantity < 0) throw new InventoryError('insufficient_on_hand', { batchId: lot.id, quantity: lot.quantity });
  await tx.update(schema.inventoryBatches).set({ quantity }).where(eq(schema.inventoryBatches.id, lot.id));
  return { ...lot, quantity };
}

async function recordMovement(
  tx: DbTx,
  m: {
    variantId: string;
    locationId: string | null;
    batchId?: string | null;
    kind: MovementKind;
    deltas: StockDeltas;
    ctx?: MovementContext;
    note?: string | null;
  },
): Promise<string> {
  const ctx = m.ctx ?? {};
  const [row] = await tx
    .insert(schema.inventoryMovements)
    .values({
      variantId: m.variantId,
      locationId: m.locationId,
      batchId: m.batchId ?? null,
      kind: m.kind,
      quantity: movementQuantity(m.kind, m.deltas),
      deltaOnHand: m.deltas.onHand,
      deltaAvailable: m.deltas.available,
      deltaCommitted: m.deltas.committed,
      deltaUnavailable: m.deltas.unavailable,
      reason: ctx.reason ?? null,
      referenceType: ctx.referenceType ?? null,
      referenceId: uuidOrNull(ctx.referenceId),
      actorUserId: uuidOrNull(ctx.actorUserId),
      note: m.note ?? ctx.note ?? null,
    })
    .returning({ id: schema.inventoryMovements.id });
  return row!.id;
}

/**
 * The lot with this number at this location, created (empty) if new, locked. An existing lot
 * keeps its dates; the caller checks the receipt's dates match.
 */
async function findOrCreateLot(
  tx: DbTx,
  lot: {
    variantId: string;
    locationId: string;
    batchNumber: string;
    mfgDate?: string | null;
    expiryDate?: string | null;
    unitCostAmount?: number | null;
    supplier?: string | null;
    notes?: string | null;
  },
): Promise<{ lot: LotRow; created: boolean }> {
  const [created] = await tx
    .insert(schema.inventoryBatches)
    .values({
      variantId: lot.variantId,
      locationId: lot.locationId,
      batchNumber: lot.batchNumber,
      mfgDate: lot.mfgDate ?? null,
      expiryDate: lot.expiryDate ?? null,
      quantity: 0,
      unitCostAmount: lot.unitCostAmount ?? null,
      supplier: lot.supplier ?? null,
      notes: lot.notes ?? null,
    })
    .onConflictDoNothing({
      target: [schema.inventoryBatches.variantId, schema.inventoryBatches.locationId, schema.inventoryBatches.batchNumber],
    })
    .returning();
  if (created) {
    const locked = await lockLot(tx, created.id);
    return { lot: locked, created: true };
  }
  const [existing] = await tx
    .select()
    .from(schema.inventoryBatches)
    .where(
      and(
        eq(schema.inventoryBatches.variantId, lot.variantId),
        eq(schema.inventoryBatches.locationId, lot.locationId),
        eq(schema.inventoryBatches.batchNumber, lot.batchNumber),
      ),
    )
    .for('update');
  if (!existing) throw new Error('lot missing after upsert');
  return { lot: existing, created: false };
}

// ---------- checkout and orders ----------

async function reserveUpTo(
  tx: DbTx,
  variantId: string,
  qty: number,
  ctx: MovementContext | undefined,
  partial: boolean,
): Promise<number> {
  if (qty <= 0) return 0;
  const variant = await variantFor(tx, variantId);
  const levels = await lockVariantLevels(tx, variantId);
  if (!levels.length) return 0;
  const locs = await locationsById(
    tx,
    levels.map((l) => l.locationId),
  );
  const settings = variant.trackBatches ? await getInventorySettings(tx) : null;
  const today = storeDate();

  const places: { level: LevelRow; capacity: number }[] = [];
  for (const level of sellingOrder(levels, locs)) {
    if (!locs.get(level.locationId)?.isActive) continue; // inactive locations fill no orders
    let lotUnits: number | null = null;
    if (settings) {
      const lots = await lotsAt(tx, variantId, level.locationId, false);
      const unav = await lotUnavailableUnits(
        tx,
        lots.map((l) => l.id),
      );
      lotUnits = fefoCapacity(asFefo(lots, unav), today, settings.minShelfLifeDays);
    }
    places.push({ level, capacity: reservableAt(level, lotUnits) });
  }
  const capacity = places.reduce((s, p) => s + p.capacity, 0);
  if (!partial && capacity < qty) return 0;

  let reserved = 0;
  for (const take of planTakes(places, qty)) {
    const d = kindDeltas('reserve', take.quantity);
    await applyToLevel(tx, take.place.level, d);
    await recordMovement(tx, { variantId, locationId: take.place.level.locationId, kind: 'reserve', deltas: d, ctx });
    reserved += take.quantity;
  }
  return reserved;
}

/** Reserve on order intent: available → committed. Returns false (and changes nothing) if short. */
export async function reserveStock(tx: DbTx, variantId: string, qty: number, ctx?: MovementContext): Promise<boolean> {
  if (qty <= 0) return true;
  return (await reserveUpTo(tx, variantId, qty, ctx, false)) >= qty;
}

/**
 * Confirm on payment (prepaid) or delivery (COD): the reserved units leave — committed and on
 * hand both go down. A batch-tracked variant draws them first-expiry first-out from sellable
 * lots, and records each lot used against `ctx.orderItemId` (order_item_allocations) for recalls
 * and returns. A paid order is not refused for want of lots: if the sellable lots ran out since
 * it reserved, short-dated and then expired lots cover it, and the movement says so.
 *
 * `qty` must be units the caller's order holds (heldUnits): when the variant's committed figure
 * is smaller, nothing moves and InventoryError 'insufficient_committed' is thrown, rather than
 * quietly taking units reserved by other orders.
 */
export async function commitStock(tx: DbTx, variantId: string, qty: number, ctx?: MovementContext): Promise<void> {
  if (qty <= 0) return;
  const variant = await variantFor(tx, variantId);
  const levels = await lockVariantLevels(tx, variantId);
  const locs = await locationsById(
    tx,
    levels.map((l) => l.locationId),
  );
  const settings = variant.trackBatches ? await getInventorySettings(tx) : null;
  const today = storeDate();
  const places = sellingOrder(levels, locs).map((level) => ({ level, capacity: level.committed }));

  for (const take of planAll(places, qty, 'insufficient_committed', { variantId })) {
    const level = take.place.level;
    await applyToLevel(tx, level, kindDeltas('commit', take.quantity));
    if (!settings) {
      await recordMovement(tx, {
        variantId,
        locationId: level.locationId,
        kind: 'commit',
        deltas: kindDeltas('commit', take.quantity),
        ctx,
      });
      continue;
    }
    const lots = await lotsAt(tx, variantId, level.locationId, true);
    const unav = await lotUnavailableUnits(
      tx,
      lots.map((l) => l.id),
    );
    const byId = new Map(lots.map((l) => [l.id, l]));
    const plan = planFefo(asFefo(lots, unav), take.quantity, today, settings.minShelfLifeDays, { fallback: true });
    for (const t of plan.takes) {
      const lot = byId.get(t.lotId)!;
      await applyToLot(tx, lot, -t.quantity);
      await recordMovement(tx, {
        variantId,
        locationId: level.locationId,
        batchId: lot.id,
        kind: 'commit',
        deltas: kindDeltas('commit', t.quantity),
        ctx,
        note:
          t.tier === 'sellable'
            ? undefined
            : `Sold from ${t.tier === 'expired' ? 'an expired' : 'a short-dated'} lot: no sellable lot was left`,
      });
      if (ctx?.orderItemId) {
        await tx.insert(schema.orderItemAllocations).values({
          orderItemId: ctx.orderItemId,
          batchId: lot.id,
          locationId: level.locationId,
          batchNumber: lot.batchNumber,
          expiryDate: lot.expiryDate,
          quantity: t.quantity,
        });
      }
    }
    if (plan.shortfall > 0) {
      // Lots and level disagree (should not happen): keep the level right, say so in the ledger.
      await recordMovement(tx, {
        variantId,
        locationId: level.locationId,
        kind: 'commit',
        deltas: kindDeltas('commit', plan.shortfall),
        ctx,
        note: 'No lot held these units',
      });
    }
  }
}

/**
 * Release a reservation (expiry / failure / cancel before capture or COD delivery): committed →
 * available. Like commitStock, `qty` must be units the order holds: a smaller committed figure
 * throws 'insufficient_committed' and changes nothing.
 */
export async function releaseStock(tx: DbTx, variantId: string, qty: number, ctx?: MovementContext): Promise<void> {
  if (qty <= 0) return;
  await variantFor(tx, variantId);
  const levels = await lockVariantLevels(tx, variantId);
  const locs = await locationsById(
    tx,
    levels.map((l) => l.locationId),
  );
  const places = sellingOrder(levels, locs).map((level) => ({ level, capacity: level.committed }));
  for (const take of planAll(places, qty, 'insufficient_committed', { variantId })) {
    const d = kindDeltas('release', take.quantity);
    await applyToLevel(tx, take.place.level, d);
    await recordMovement(tx, { variantId, locationId: take.place.level.locationId, kind: 'release', deltas: d, ctx });
  }
}

/**
 * Units come back (return received, paid order cancelled): on hand goes up, as sellable stock
 * ('return_restock') or as unavailable ('return_damaged'). A batch-tracked variant puts them
 * back into the lots `ctx.orderItemId` was sold from, else into the newest lot. Sellable units
 * landing in a lot already expired are moved straight to unavailable with an 'expire' movement.
 */
async function putBack(
  tx: DbTx,
  variantId: string,
  qty: number,
  kind: 'return_restock' | 'return_damaged',
  ctx: MovementContext | undefined,
): Promise<void> {
  if (qty <= 0) return;
  const variant = await variantFor(tx, variantId);
  const levels = await lockVariantLevels(tx, variantId);
  const targetLocationId = ctx?.locationId ?? (await defaultLocationId(tx)) ?? levels[0]?.locationId ?? null;
  if (!targetLocationId) throw new InventoryError('location_not_found', { variantId });
  const levelAt = new Map(levels.map((l) => [l.locationId, l]));
  const getLevel = async (locationId: string) => levelAt.get(locationId) ?? (await lockLevelAt(tx, variantId, locationId));

  const place = async (locationId: string, units: number, lot: LotRow | null) => {
    let level = await getLevel(locationId);
    const d = kindDeltas(kind, units);
    level = await applyToLevel(tx, level, d);
    if (lot) lot = await applyToLot(tx, lot, units);
    await recordMovement(tx, { variantId, locationId, batchId: lot?.id ?? null, kind, deltas: d, ctx });
    if (lot && kind === 'return_restock' && lot.expiredAt) {
      const e = kindDeltas('expire', units);
      level = await applyToLevel(tx, level, e);
      await recordMovement(tx, {
        variantId,
        locationId,
        batchId: lot.id,
        kind: 'expire',
        deltas: e,
        ctx,
        note: 'Returned into an expired lot',
      });
    }
    levelAt.set(locationId, level);
  };

  if (!variant.trackBatches) {
    await place(targetLocationId, qty, null);
    return;
  }

  let remainder = qty;
  if (ctx?.orderItemId) {
    const allocations = await tx
      .select({ batchId: schema.orderItemAllocations.batchId, quantity: schema.orderItemAllocations.quantity })
      .from(schema.orderItemAllocations)
      .where(eq(schema.orderItemAllocations.orderItemId, ctx.orderItemId))
      // The order FEFO allocated them in (one commit shares a timestamp): earliest expiry first.
      .orderBy(
        asc(schema.orderItemAllocations.createdAt),
        sql`${schema.orderItemAllocations.expiryDate} asc nulls last`,
        asc(schema.orderItemAllocations.id),
      );
    const plan = planReturnLots(allocations, qty);
    for (const t of [...plan.takes].sort((a, b) => (a.batchId < b.batchId ? -1 : 1))) {
      const [lot] = await tx
        .select()
        .from(schema.inventoryBatches)
        .where(eq(schema.inventoryBatches.id, t.batchId))
        .for('update');
      if (!lot || lot.variantId !== variantId) continue; // lot deleted: falls to the newest lot below
      await place(lot.locationId, t.quantity, lot);
      remainder -= t.quantity;
    }
  }
  if (remainder <= 0) return;

  // No (remaining) allocation: the newest lot at the target location, else a copy of the
  // variant's newest lot there, else no lot at all (nothing to attach the units to).
  const [newestHere] = await tx
    .select()
    .from(schema.inventoryBatches)
    .where(and(eq(schema.inventoryBatches.variantId, variantId), eq(schema.inventoryBatches.locationId, targetLocationId)))
    .orderBy(desc(schema.inventoryBatches.receivedAt), desc(schema.inventoryBatches.id))
    .limit(1)
    .for('update');
  if (newestHere) {
    await place(targetLocationId, remainder, newestHere);
    return;
  }
  const [newestAnywhere] = await tx
    .select()
    .from(schema.inventoryBatches)
    .where(eq(schema.inventoryBatches.variantId, variantId))
    .orderBy(desc(schema.inventoryBatches.receivedAt), desc(schema.inventoryBatches.id))
    .limit(1);
  if (newestAnywhere) {
    await getLevel(targetLocationId); // level before lot (lock order)
    const { lot } = await findOrCreateLot(tx, {
      variantId,
      locationId: targetLocationId,
      batchNumber: newestAnywhere.batchNumber,
      mfgDate: newestAnywhere.mfgDate,
      expiryDate: newestAnywhere.expiryDate,
      unitCostAmount: newestAnywhere.unitCostAmount,
      supplier: newestAnywhere.supplier,
    });
    await place(targetLocationId, remainder, lot);
    return;
  }
  await place(targetLocationId, remainder, null);
}

/** Returned (or cancelled-after-payment) units back into sellable stock. */
export async function restock(tx: DbTx, variantId: string, qty: number, ctx?: MovementContext): Promise<void> {
  await putBack(tx, variantId, qty, 'return_restock', ctx);
}

/** Returned units kept but not sellable: on hand and unavailable go up. */
export async function returnDamaged(tx: DbTx, variantId: string, qty: number, ctx?: MovementContext): Promise<void> {
  await putBack(tx, variantId, qty, 'return_damaged', ctx);
}

// ---------- reservation expiry (BR-03) ----------

/** order_events type written when the expiry job voids an unpaid checkout. */
export const RESERVATION_EXPIRED_EVENT = 'reservation_expired';

/**
 * Void an unpaid checkout and release its reserved stock. The caller holds the order's row lock
 * and has checked it is still 'pending' — the status change is what stops a second release.
 */
export async function expireCheckoutReservation(tx: DbTx, orderId: string, minutes: number): Promise<number> {
  const items = await tx
    .select({
      id: schema.orderItems.id,
      variantId: schema.orderItems.variantId,
      quantity: schema.orderItems.quantity,
      stockShortQty: schema.orderItems.stockShortQty,
    })
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, orderId))
    .orderBy(asc(schema.orderItems.variantId));
  let units = 0;
  for (const it of items) {
    const held = heldUnits(it);
    if (!it.variantId || held <= 0) continue;
    await releaseStock(tx, it.variantId, held, {
      referenceType: 'order',
      referenceId: orderId,
      orderItemId: it.id,
      note: `Checkout unpaid after ${minutes} minutes`,
    });
    units += held;
  }
  const now = new Date();
  await tx
    .update(schema.orders)
    .set({ status: 'cancelled', paymentStatus: 'voided', cancelledAt: now, updatedAt: now })
    .where(eq(schema.orders.id, orderId));
  await tx
    .update(schema.payments)
    .set({ status: 'failed' })
    .where(and(eq(schema.payments.orderId, orderId), eq(schema.payments.status, 'created')));
  await tx.insert(schema.orderEvents).values({
    orderId,
    type: RESERVATION_EXPIRED_EVENT,
    message: `Checkout not paid within ${minutes} minutes · reserved stock released`,
    actor: 'system',
    data: { minutes, units },
  });
  return units;
}

/** Whether this order was voided by the reservation-expiry job (so a late payment may revive it). */
export async function wasReservationExpired(tx: DbTx, orderId: string): Promise<boolean> {
  const [ev] = await tx
    .select({ id: schema.orderEvents.id })
    .from(schema.orderEvents)
    .where(and(eq(schema.orderEvents.orderId, orderId), eq(schema.orderEvents.type, RESERVATION_EXPIRED_EVENT)))
    .limit(1);
  return !!ev;
}

/**
 * A payment landed for a checkout the expiry job already voided. The money is real, so the order
 * is reopened and its stock reserved again as far as stock allows, line by line in variant order
 * (the lock order). Units a line cannot cover are stored on it (order_items.stock_short_qty), so
 * every later commit, release or restock moves only what the line holds (heldUnits), and recorded
 * as a 'stock_shortfall' order event (with the missing units per line). The order is held from
 * fulfilment until staff reserve them again after restocking, or cancel it; nothing is ever taken
 * from another order's reservation.
 *
 * The order's own prescription (orders.prescription_id) is re-checked here too: the voided
 * checkout let a pending prescription go, so another order may have taken it since. The event
 * records the hold (`data.prescriptionHold`); the fulfilment routes enforce it.
 *
 * Returns the units still short across the order (0 when everything was reserved again).
 */
export async function restoreExpiredReservation(tx: DbTx, orderId: string): Promise<number> {
  const items = await tx
    .select({ id: schema.orderItems.id, variantId: schema.orderItems.variantId, quantity: schema.orderItems.quantity })
    .from(schema.orderItems)
    .where(eq(schema.orderItems.orderId, orderId))
    .orderBy(asc(schema.orderItems.variantId), asc(schema.orderItems.id));
  const lines: ShortfallLine[] = [];
  for (const it of items) {
    if (!it.variantId) continue;
    const got = await reserveUpTo(
      tx,
      it.variantId,
      it.quantity,
      { referenceType: 'order', referenceId: orderId, orderItemId: it.id, note: 'Paid after the reservation expired' },
      true,
    );
    await tx
      .update(schema.orderItems)
      .set({ stockShortQty: it.quantity - got })
      .where(eq(schema.orderItems.id, it.id));
    lines.push({ orderItemId: it.id, variantId: it.variantId, ordered: it.quantity, reserved: got });
  }
  await tx
    .update(schema.orders)
    .set({ status: 'open', cancelledAt: null, updatedAt: new Date() })
    .where(eq(schema.orders.id, orderId));
  const short = shortfallOf(lines);
  const missing = short.reduce((s, l) => s + l.short, 0);
  const rxHold = await prescriptionHold(orderId, tx);
  await tx.insert(schema.orderEvents).values(
    short.length
      ? {
          orderId,
          type: 'stock_shortfall',
          message: `Paid after the reservation expired · ${missing} unit${missing === 1 ? '' : 's'} could not be reserved again; restock and reserve again, or cancel the order`,
          actor: 'system',
          data: { lines: short, ...(rxHold ? { prescriptionHold: rxHold } : {}) },
        }
      : {
          orderId,
          type: 'reservation_restored',
          message: 'Paid after the reservation expired · stock reserved again',
          actor: 'system',
          ...(rxHold ? { data: { prescriptionHold: rxHold } } : {}),
        },
  );
  return missing;
}

/**
 * Staff resolve a late payment's shortfall once stock is back (POST
 * /v1/admin/orders/:id/stock-shortfall/reserve): each short line reserves its missing units as far
 * as stock allows, in variant order, never from another order. When the order's stock is already
 * committed (`commit`: a paid prepaid order), the units are committed straight away, as they would
 * have been at payment. The caller holds the order's row lock. Returns the units reserved now and
 * the units still short.
 */
export async function reserveShortfall(
  tx: DbTx,
  orderId: string,
  opts: { commit: boolean; actorUserId?: string | null },
): Promise<{ reserved: number; short: number }> {
  const items = await tx
    .select({
      id: schema.orderItems.id,
      variantId: schema.orderItems.variantId,
      stockShortQty: schema.orderItems.stockShortQty,
    })
    .from(schema.orderItems)
    .where(and(eq(schema.orderItems.orderId, orderId), gt(schema.orderItems.stockShortQty, 0)))
    .orderBy(asc(schema.orderItems.variantId), asc(schema.orderItems.id));
  let reserved = 0;
  let short = 0;
  for (const it of items) {
    // A deleted variant can never be reserved again: the order can only be cancelled.
    const got = it.variantId
      ? await reserveUpTo(
          tx,
          it.variantId,
          it.stockShortQty,
          {
            referenceType: 'order',
            referenceId: orderId,
            orderItemId: it.id,
            actorUserId: opts.actorUserId,
            note: 'Shortfall reserved after restocking',
          },
          true,
        )
      : 0;
    if (got > 0) {
      if (opts.commit) {
        await commitStock(tx, it.variantId!, got, {
          referenceType: 'order',
          referenceId: orderId,
          orderItemId: it.id,
          actorUserId: opts.actorUserId,
        });
      }
      await tx
        .update(schema.orderItems)
        .set({ stockShortQty: it.stockShortQty - got })
        .where(eq(schema.orderItems.id, it.id));
    }
    reserved += got;
    short += it.stockShortQty - got;
  }
  return { reserved, short };
}

// ---------- staff operations ----------

export interface ReceiveLine {
  variantId: string;
  locationId: string;
  quantity: number;
  batchNumber?: string | null;
  mfgDate?: string | null;
  expiryDate?: string | null;
  unitCostAmount?: number | null;
  supplier?: string | null;
}

/** Goods in: on hand and available go up; a batch-tracked variant adds to (or opens) the named lot. */
export async function receiveStock(
  tx: DbTx,
  line: ReceiveLine,
  ctx?: MovementContext,
): Promise<{ movementId: string; batchId: string | null; level: LevelRow }> {
  if (!Number.isInteger(line.quantity) || line.quantity < 1) throw new RangeError('quantity must be ≥ 1');
  const variant = await variantFor(tx, line.variantId);
  const loc = await locationFor(tx, line.locationId);
  if (!loc.isActive) throw new InventoryError('location_inactive', { locationId: line.locationId });
  let level = await lockLevelAt(tx, line.variantId, line.locationId);

  let batchId: string | null = null;
  if (variant.trackBatches) {
    const settings = await getInventorySettings(tx);
    const err = lotInputError({ trackBatches: true, ...line }, settings, storeDate());
    if (err) throw new InventoryError(err, { variantId: line.variantId, batchNumber: line.batchNumber ?? null });
    const batchNumber = line.batchNumber!.trim();
    const { lot, created } = await findOrCreateLot(tx, {
      variantId: line.variantId,
      locationId: line.locationId,
      batchNumber,
      mfgDate: line.mfgDate,
      expiryDate: line.expiryDate,
      unitCostAmount: line.unitCostAmount,
      supplier: line.supplier,
    });
    if (!created) {
      if (!lotDatesMatch(lot, line)) {
        throw new InventoryError('batch_dates_mismatch', {
          variantId: line.variantId,
          batchNumber,
          mfgDate: lot.mfgDate,
          expiryDate: lot.expiryDate,
        });
      }
      if (lotIsExpired(lot)) throw new InventoryError('batch_expired', { variantId: line.variantId, batchNumber });
    }
    const updated = await applyToLot(tx, lot, line.quantity);
    if (!created && (updated.unitCostAmount == null || updated.supplier == null)) {
      await tx
        .update(schema.inventoryBatches)
        .set({
          unitCostAmount: updated.unitCostAmount ?? line.unitCostAmount ?? null,
          supplier: updated.supplier ?? line.supplier ?? null,
        })
        .where(eq(schema.inventoryBatches.id, lot.id));
    }
    batchId = lot.id;
  }

  const d = kindDeltas('receive', line.quantity);
  level = await applyToLevel(tx, level, d);
  const movementId = await recordMovement(tx, {
    variantId: line.variantId,
    locationId: line.locationId,
    batchId,
    kind: 'receive',
    deltas: d,
    ctx,
  });
  return { movementId, batchId, level };
}

export interface LevelChange {
  variantId: string;
  locationId: string;
  /** Required for a batch-tracked variant; ignored otherwise. */
  batchId?: string | null;
}

/** A lot named by number instead of id: found at the location, or opened (empty) with these dates. */
export interface LotByNumber {
  batchNumber: string;
  mfgDate?: string | null;
  expiryDate?: string | null;
}

async function prepareChange(tx: DbTx, input: LevelChange, openLot?: LotByNumber) {
  const variant = await variantFor(tx, input.variantId);
  const loc = await locationFor(tx, input.locationId);
  const level = await lockLevelAt(tx, input.variantId, input.locationId);
  if (!variant.trackBatches) return { loc, level, lot: null, lotUnavailable: 0 };
  if (!input.batchId && openLot?.batchNumber?.trim()) {
    const batchNumber = openLot.batchNumber.trim();
    const [existing] = await tx
      .select({ id: schema.inventoryBatches.id })
      .from(schema.inventoryBatches)
      .where(
        and(
          eq(schema.inventoryBatches.variantId, input.variantId),
          eq(schema.inventoryBatches.locationId, input.locationId),
          eq(schema.inventoryBatches.batchNumber, batchNumber),
        ),
      );
    if (!existing) {
      if (!loc.isActive) throw new InventoryError('location_inactive', { locationId: input.locationId });
      const err = lotInputError({ trackBatches: true, ...openLot }, await getInventorySettings(tx), storeDate());
      if (err) throw new InventoryError(err, { variantId: input.variantId, batchNumber });
    }
    const { lot, created } = await findOrCreateLot(tx, {
      variantId: input.variantId,
      locationId: input.locationId,
      batchNumber,
      mfgDate: openLot.mfgDate,
      expiryDate: openLot.expiryDate,
    });
    if (!created && !lotDatesMatch(lot, openLot)) {
      throw new InventoryError('batch_dates_mismatch', { batchNumber, mfgDate: lot.mfgDate, expiryDate: lot.expiryDate });
    }
    const unav = await lotUnavailableUnits(tx, [lot.id]);
    return { loc, level, lot, lotUnavailable: unav.get(lot.id) ?? 0 };
  }
  if (!input.batchId) throw new InventoryError('batch_required', { variantId: input.variantId });
  const lot = await lockLot(tx, input.batchId);
  if (lot.variantId !== input.variantId || lot.locationId !== input.locationId) {
    throw new InventoryError('batch_not_found', { batchId: input.batchId });
  }
  const unav = await lotUnavailableUnits(tx, [lot.id]);
  return { loc, level, lot, lotUnavailable: unav.get(lot.id) ?? 0 };
}

function lotIsExpired(lot: LotRow): boolean {
  return !!lot.expiredAt || lotTier(lot, storeDate(), 0) === 'expired';
}

/** Manual correction, signed: on hand and available move together. */
export async function adjustStock(
  tx: DbTx,
  input: LevelChange & { quantity: number },
  ctx?: MovementContext,
): Promise<{ level: LevelRow; movementId: string }> {
  if (!Number.isInteger(input.quantity) || input.quantity === 0) throw new RangeError('quantity must be a non-zero integer');
  const { loc, level, lot, lotUnavailable } = await prepareChange(tx, input);
  if (input.quantity > 0 && !loc.isActive) throw new InventoryError('location_inactive', { locationId: input.locationId });
  if (lot) {
    if (input.quantity > 0 && lotIsExpired(lot)) throw new InventoryError('batch_expired', { batchId: lot.id });
    if (input.quantity < 0 && lot.quantity - lotUnavailable < -input.quantity) {
      throw new InventoryError('insufficient_available', { batchId: lot.id, available: lot.quantity - lotUnavailable });
    }
    await applyToLot(tx, lot, input.quantity);
  }
  const d = kindDeltas('adjust', input.quantity);
  const next = await applyToLevel(tx, level, d);
  const movementId = await recordMovement(tx, {
    variantId: input.variantId,
    locationId: input.locationId,
    batchId: lot?.id ?? null,
    kind: 'adjust',
    deltas: d,
    ctx,
  });
  return { level: next, movementId };
}

/**
 * Stock count: on hand (of the lot, for a batch-tracked variant) is set to the counted figure and
 * the difference lands on available. A count that matched still writes a (zero) movement, so the
 * ledger shows when stock was last counted. `lot` names the lot by number instead of `batchId`
 * (CSV import); a lot not yet known at the location is opened, with the same date rules as a receipt.
 */
export async function countStock(
  tx: DbTx,
  input: LevelChange & { counted: number; lot?: LotByNumber },
  ctx?: MovementContext,
): Promise<{ level: LevelRow; movementId: string }> {
  if (!Number.isInteger(input.counted) || input.counted < 0) throw new RangeError('counted must be an integer ≥ 0');
  const { loc, level, lot, lotUnavailable } = await prepareChange(tx, input, input.lot);
  let d: StockDeltas;
  if (lot) {
    if (lotIsExpired(lot)) throw new InventoryError('batch_expired', { batchId: lot.id });
    if (input.counted < lotUnavailable) {
      throw new InventoryError('insufficient_unavailable', { batchId: lot.id, unavailable: lotUnavailable });
    }
    d = countDeltas(lot.quantity, input.counted);
    await applyToLot(tx, lot, d.onHand);
  } else {
    d = countDeltas(level.onHand, input.counted);
  }
  if (d.onHand > 0 && !loc.isActive) throw new InventoryError('location_inactive', { locationId: input.locationId });
  const next = await applyToLevel(tx, level, d);
  const movementId = await recordMovement(tx, {
    variantId: input.variantId,
    locationId: input.locationId,
    batchId: lot?.id ?? null,
    kind: 'count',
    deltas: d,
    ctx,
  });
  return { level: next, movementId };
}

/** Sellable → unavailable (damaged, quarantined, recalled). */
export async function damageStock(
  tx: DbTx,
  input: LevelChange & { quantity: number },
  ctx?: MovementContext,
): Promise<{ level: LevelRow; movementId: string }> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) throw new RangeError('quantity must be ≥ 1');
  const { level, lot, lotUnavailable } = await prepareChange(tx, input);
  if (lot && lot.quantity - lotUnavailable < input.quantity) {
    throw new InventoryError('insufficient_available', { batchId: lot.id, available: lot.quantity - lotUnavailable });
  }
  const d = kindDeltas('damage', input.quantity);
  const next = await applyToLevel(tx, level, d);
  const movementId = await recordMovement(tx, {
    variantId: input.variantId,
    locationId: input.locationId,
    batchId: lot?.id ?? null,
    kind: 'damage',
    deltas: d,
    ctx,
  });
  return { level: next, movementId };
}

/** Unavailable units destroyed or disposed of: they leave on hand. */
export async function writeOffStock(
  tx: DbTx,
  input: LevelChange & { quantity: number },
  ctx?: MovementContext,
): Promise<{ level: LevelRow; movementId: string }> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) throw new RangeError('quantity must be ≥ 1');
  const { level, lot, lotUnavailable } = await prepareChange(tx, input);
  if (lot) {
    if (lotUnavailable < input.quantity) {
      throw new InventoryError('insufficient_unavailable', { batchId: lot.id, unavailable: lotUnavailable });
    }
    await applyToLot(tx, lot, -input.quantity);
  }
  const d = kindDeltas('write_off', input.quantity);
  const next = await applyToLevel(tx, level, d);
  const movementId = await recordMovement(tx, {
    variantId: input.variantId,
    locationId: input.locationId,
    batchId: lot?.id ?? null,
    kind: 'write_off',
    deltas: d,
    ctx,
  });
  return { level: next, movementId };
}

/**
 * Move available units between locations. A lot moves with its number and dates (opening the
 * same lot at the destination if needed). Writes a transfer_out and a transfer_in movement
 * sharing one reference id.
 */
export async function transferStock(
  tx: DbTx,
  input: { variantId: string; fromLocationId: string; toLocationId: string; quantity: number; batchId?: string | null },
  ctx?: MovementContext,
): Promise<{ from: LevelRow; to: LevelRow; transferId: string }> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) throw new RangeError('quantity must be ≥ 1');
  if (input.fromLocationId === input.toLocationId) throw new InventoryError('same_location');
  const variant = await variantFor(tx, input.variantId);
  await locationFor(tx, input.fromLocationId);
  const dest = await locationFor(tx, input.toLocationId);
  if (!dest.isActive) throw new InventoryError('location_inactive', { locationId: input.toLocationId });

  // Levels in location-id order, then lots by id.
  const [firstId, secondId] = [input.fromLocationId, input.toLocationId].sort();
  const first = await lockLevelAt(tx, input.variantId, firstId!);
  const second = await lockLevelAt(tx, input.variantId, secondId!);
  let from = first.locationId === input.fromLocationId ? first : second;
  let to = first.locationId === input.toLocationId ? first : second;

  let fromLot: LotRow | null = null;
  let toLot: LotRow | null = null;
  if (variant.trackBatches) {
    if (!input.batchId) throw new InventoryError('batch_required', { variantId: input.variantId });
    fromLot = await lockLot(tx, input.batchId);
    if (fromLot.variantId !== input.variantId || fromLot.locationId !== input.fromLocationId) {
      throw new InventoryError('batch_not_found', { batchId: input.batchId });
    }
    const unav = await lotUnavailableUnits(tx, [fromLot.id]);
    const sellable = fromLot.quantity - (unav.get(fromLot.id) ?? 0);
    if (sellable < input.quantity) {
      throw new InventoryError('insufficient_available', { batchId: fromLot.id, available: sellable });
    }
    const opened = await findOrCreateLot(tx, {
      variantId: input.variantId,
      locationId: input.toLocationId,
      batchNumber: fromLot.batchNumber,
      mfgDate: fromLot.mfgDate,
      expiryDate: fromLot.expiryDate,
      unitCostAmount: fromLot.unitCostAmount,
      supplier: fromLot.supplier,
    });
    toLot = opened.lot;
    if (!opened.created && (toLot.mfgDate !== fromLot.mfgDate || toLot.expiryDate !== fromLot.expiryDate)) {
      throw new InventoryError('batch_dates_mismatch', { batchNumber: fromLot.batchNumber });
    }
    if (toLot.expiredAt) throw new InventoryError('batch_expired', { batchId: toLot.id });
  }

  const transferId = uuidOrNull(ctx?.referenceId) ?? randomUUID();
  const moveCtx: MovementContext = { ...ctx, referenceType: ctx?.referenceType ?? 'transfer', referenceId: transferId };

  const out = kindDeltas('transfer_out', input.quantity);
  from = await applyToLevel(tx, from, out);
  if (fromLot) await applyToLot(tx, fromLot, -input.quantity);
  await recordMovement(tx, {
    variantId: input.variantId,
    locationId: input.fromLocationId,
    batchId: fromLot?.id ?? null,
    kind: 'transfer_out',
    deltas: out,
    ctx: moveCtx,
  });

  const into = kindDeltas('transfer_in', input.quantity);
  to = await applyToLevel(tx, to, into);
  if (toLot) await applyToLot(tx, toLot, input.quantity);
  await recordMovement(tx, {
    variantId: input.variantId,
    locationId: input.toLocationId,
    batchId: toLot?.id ?? null,
    kind: 'transfer_in',
    deltas: into,
    ctx: moveCtx,
  });
  return { from, to, transferId };
}

/**
 * Move a lot past its expiry date to unavailable, once (sets expired_at). Units already reserved
 * by open orders stay committed (they cannot be taken back here); commit draws on them only if no
 * sellable lot is left. Returns null if the lot was already expired.
 */
export async function expireBatch(
  tx: DbTx,
  batchId: string,
  ctx?: MovementContext,
): Promise<{ moved: number; held: number; movementId: string | null } | null> {
  const [peek] = await tx
    .select({ variantId: schema.inventoryBatches.variantId, locationId: schema.inventoryBatches.locationId })
    .from(schema.inventoryBatches)
    .where(eq(schema.inventoryBatches.id, batchId));
  if (!peek) throw new InventoryError('batch_not_found', { batchId });
  await variantFor(tx, peek.variantId);
  let level = await lockLevelAt(tx, peek.variantId, peek.locationId);
  const lot = await lockLot(tx, batchId);
  if (lot.expiredAt) return null;
  const unav = await lotUnavailableUnits(tx, [lot.id]);
  const sellable = Math.max(0, lot.quantity - (unav.get(lot.id) ?? 0));
  const moved = Math.min(sellable, Math.max(0, level.available));
  const held = sellable - moved;
  let movementId: string | null = null;
  if (moved > 0) {
    const d = kindDeltas('expire', moved);
    level = await applyToLevel(tx, level, d);
    movementId = await recordMovement(tx, {
      variantId: lot.variantId,
      locationId: lot.locationId,
      batchId: lot.id,
      kind: 'expire',
      deltas: d,
      ctx: { referenceType: 'system', ...ctx },
      note: held > 0 ? `${held} unit${held === 1 ? '' : 's'} already reserved by open orders stay committed` : undefined,
    });
  }
  await tx.update(schema.inventoryBatches).set({ expiredAt: new Date() }).where(eq(schema.inventoryBatches.id, lot.id));
  return { moved, held, movementId };
}

/**
 * The product form's stock field, as a change. The form sends the variant's available total it
 * loaded (`loadedAvailable`) and the figure typed over it (`available`), only for a field the user
 * edited; the difference is applied at the default location (or `ctx.locationId`) as an 'adjust'
 * movement. Units orders reserved or sold while the form was open stay taken. Refused with
 * 'stock_changed' when the change would take the variant's available total below zero as it is
 * now, and with 'batch_tracked' for a batch-tracked variant (its stock moves only by lot).
 */
export async function adjustFromProductForm(
  tx: DbTx,
  variantId: string,
  input: { available: number; loadedAvailable: number },
  ctx?: MovementContext,
): Promise<void> {
  const { available, loadedAvailable } = input;
  if (!Number.isInteger(available) || available < 0) throw new RangeError('available must be an integer ≥ 0');
  if (!Number.isInteger(loadedAvailable) || loadedAvailable < 0) {
    throw new RangeError('loadedAvailable must be an integer ≥ 0');
  }
  if (available === loadedAvailable) return;
  const variant = await variantFor(tx, variantId);
  const levels = await lockVariantLevels(tx, variantId);
  const total = levels.reduce((s, l) => s + l.available, 0);
  if (variant.trackBatches) throw new InventoryError('batch_tracked', { variantId, available: total });
  const delta = productFormDelta(total, available, loadedAvailable);
  if (delta === null) throw new InventoryError('stock_changed', { variantId, available: total, loadedAvailable });
  if (delta === 0) return;
  const locationId = ctx?.locationId ?? (await defaultLocationId(tx));
  if (!locationId) throw new InventoryError('location_not_found', { variantId });
  const level = levels.find((l) => l.locationId === locationId) ?? (await lockLevelAt(tx, variantId, locationId));
  const d = kindDeltas('adjust', delta);
  await applyToLevel(tx, level, d);
  await recordMovement(tx, {
    variantId,
    locationId,
    kind: 'adjust',
    deltas: d,
    ctx: { referenceType: 'manual', reason: 'correction', note: 'Set from the product form', ...ctx },
  });
}

/**
 * Turn batch tracking on or off for a variant. On: refused while any unit is unavailable (it
 * could not be attributed to a lot); stock on hand at each location becomes the opening lot
 * (a zero-delta 'count' movement records it). Off: refused while any lot holds units.
 */
export async function setBatchTracking(
  tx: DbTx,
  variantId: string,
  on: boolean,
  opening: { batchNumber?: string | null; expiryDate?: string | null } = {},
  ctx?: MovementContext,
): Promise<{ changed: boolean; openedLots: number }> {
  const variant = await variantFor(tx, variantId, 'update');
  if (variant.trackBatches === on) return { changed: false, openedLots: 0 };
  const levels = await lockVariantLevels(tx, variantId);

  if (!on) {
    const [held] = await tx
      .select({ units: sql<number>`coalesce(sum(${schema.inventoryBatches.quantity}), 0)::int` })
      .from(schema.inventoryBatches)
      .where(eq(schema.inventoryBatches.variantId, variantId));
    if (Number(held?.units ?? 0) > 0) throw new InventoryError('batches_hold_stock', { variantId });
    await tx.update(schema.variants).set({ trackBatches: false }).where(eq(schema.variants.id, variantId));
    return { changed: true, openedLots: 0 };
  }

  if (levels.some((l) => l.unavailable > 0)) throw new InventoryError('unavailable_stock', { variantId });
  const stocked = levels.filter((l) => l.onHand > 0);
  const batchNumber = opening.batchNumber?.trim();
  if (stocked.length && !batchNumber) throw new InventoryError('opening_batch_required', { variantId });
  if (stocked.length) {
    const err = lotInputError(
      { trackBatches: true, batchNumber, expiryDate: opening.expiryDate ?? null },
      { requireExpiryForBatches: false },
      storeDate(),
    );
    if (err) throw new InventoryError(err, { variantId });
  }
  for (const level of stocked) {
    const { lot, created } = await findOrCreateLot(tx, {
      variantId,
      locationId: level.locationId,
      batchNumber: batchNumber!,
      expiryDate: opening.expiryDate ?? null,
    });
    if (!created && (lot.quantity > 0 || (opening.expiryDate && lot.expiryDate !== opening.expiryDate))) {
      throw new InventoryError('batch_dates_mismatch', { batchNumber });
    }
    await applyToLot(tx, lot, level.onHand);
    // The units were already on hand: no figure changes, but the ledger shows where the lot came from.
    await tx.insert(schema.inventoryMovements).values({
      variantId,
      locationId: level.locationId,
      batchId: lot.id,
      kind: 'count',
      quantity: level.onHand,
      referenceType: ctx?.referenceType ?? 'manual',
      actorUserId: uuidOrNull(ctx?.actorUserId),
      note: 'Opening lot: stock on hand when batch tracking was turned on',
    });
  }
  await tx.update(schema.variants).set({ trackBatches: true }).where(eq(schema.variants.id, variantId));
  return { changed: true, openedLots: stocked.length };
}

/**
 * Correct a lot's number, dates or notes (no figures change, so no movement; the route audits
 * it). Dates of a lot already expired by the job are fixed: its units have left the sellable
 * figures and there is no movement to bring them back.
 */
export async function updateBatchDetails(
  tx: DbTx,
  batchId: string,
  patch: {
    batchNumber?: string;
    mfgDate?: string | null;
    expiryDate?: string | null;
    supplier?: string | null;
    notes?: string | null;
    unitCostAmount?: number | null;
  },
): Promise<{ before: LotRow; after: LotRow }> {
  const lot = await lockLot(tx, batchId);
  const datesChange =
    (patch.mfgDate !== undefined && patch.mfgDate !== lot.mfgDate) ||
    (patch.expiryDate !== undefined && patch.expiryDate !== lot.expiryDate);
  if (datesChange && lot.expiredAt) throw new InventoryError('batch_expired', { batchId });
  const mfgDate = patch.mfgDate !== undefined ? patch.mfgDate : lot.mfgDate;
  const expiryDate = patch.expiryDate !== undefined ? patch.expiryDate : lot.expiryDate;
  if (mfgDate && expiryDate && mfgDate > expiryDate) throw new InventoryError('invalid_date', { batchId });
  if (patch.expiryDate === null && lot.expiryDate) {
    const settings = await getInventorySettings(tx);
    if (settings.requireExpiryForBatches) throw new InventoryError('expiry_required', { batchId });
  }
  const batchNumber = patch.batchNumber?.trim();
  if (batchNumber && batchNumber !== lot.batchNumber) {
    const [taken] = await tx
      .select({ id: schema.inventoryBatches.id })
      .from(schema.inventoryBatches)
      .where(
        and(
          eq(schema.inventoryBatches.variantId, lot.variantId),
          eq(schema.inventoryBatches.locationId, lot.locationId),
          eq(schema.inventoryBatches.batchNumber, batchNumber),
        ),
      )
      .limit(1);
    if (taken) throw new InventoryError('batch_number_taken', { batchNumber });
  }
  const next = {
    batchNumber: batchNumber || lot.batchNumber,
    mfgDate,
    expiryDate,
    supplier: patch.supplier !== undefined ? patch.supplier : lot.supplier,
    notes: patch.notes !== undefined ? patch.notes : lot.notes,
    unitCostAmount: patch.unitCostAmount !== undefined ? patch.unitCostAmount : lot.unitCostAmount,
  };
  await tx.update(schema.inventoryBatches).set(next).where(eq(schema.inventoryBatches.id, batchId));
  return { before: lot, after: { ...lot, ...next } };
}
