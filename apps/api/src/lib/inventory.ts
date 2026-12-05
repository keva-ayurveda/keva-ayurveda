/**
 * Transactional stock movements (Backend §10). All functions must run INSIDE a
 * `db.transaction(...)` so the `SELECT … FOR UPDATE` row locks hold: no two orders can
 * double-commit the last unit. Invariant: available = on_hand − committed − unavailable.
 */
import { db, schema } from '@store/db';
import { eq } from 'drizzle-orm';

export type DbTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function lockLevels(tx: DbTx, variantId: string) {
  return tx
    .select()
    .from(schema.inventoryLevels)
    .where(eq(schema.inventoryLevels.variantId, variantId))
    .for('update');
}

/** Reserve on order intent: committed += qty, available -= qty. Returns false if oversold. */
export async function reserveStock(tx: DbTx, variantId: string, qty: number): Promise<boolean> {
  const levels = await lockLevels(tx, variantId);
  const totalAvailable = levels.reduce((s, r) => s + r.available, 0);
  if (totalAvailable < qty) return false;

  let remaining = qty;
  for (const row of levels) {
    if (remaining <= 0) break;
    const take = Math.min(row.available, remaining);
    if (take <= 0) continue;
    await tx
      .update(schema.inventoryLevels)
      .set({ committed: row.committed + take, available: row.available - take, updatedAt: new Date() })
      .where(eq(schema.inventoryLevels.id, row.id));
    remaining -= take;
  }
  return remaining <= 0;
}

/** Confirm on payment/COD-delivered: move committed → on_hand (both −= qty; available unchanged). */
export async function commitStock(tx: DbTx, variantId: string, qty: number): Promise<void> {
  const levels = await lockLevels(tx, variantId);
  let remaining = qty;
  for (const row of levels) {
    if (remaining <= 0) break;
    const take = Math.min(row.committed, remaining);
    if (take <= 0) continue;
    await tx
      .update(schema.inventoryLevels)
      .set({ committed: row.committed - take, onHand: row.onHand - take, updatedAt: new Date() })
      .where(eq(schema.inventoryLevels.id, row.id));
    remaining -= take;
  }
}

/** Release a pre-payment reservation (expiry/failure/cancel before capture): reverse reserve. */
export async function releaseStock(tx: DbTx, variantId: string, qty: number): Promise<void> {
  const levels = await lockLevels(tx, variantId);
  let remaining = qty;
  for (const row of levels) {
    if (remaining <= 0) break;
    const take = Math.min(row.committed, remaining);
    if (take <= 0) continue;
    await tx
      .update(schema.inventoryLevels)
      .set({ committed: row.committed - take, available: row.available + take, updatedAt: new Date() })
      .where(eq(schema.inventoryLevels.id, row.id));
    remaining -= take;
  }
}

/** Restock after a captured order is cancelled/RTO'd: on_hand += qty, available += qty. */
export async function restock(tx: DbTx, variantId: string, qty: number): Promise<void> {
  const levels = await lockLevels(tx, variantId);
  const row = levels[0];
  if (!row) return;
  await tx
    .update(schema.inventoryLevels)
    .set({ onHand: row.onHand + qty, available: row.available + qty, updatedAt: new Date() })
    .where(eq(schema.inventoryLevels.id, row.id));
}
