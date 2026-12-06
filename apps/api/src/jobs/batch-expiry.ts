import { and, asc, isNotNull, isNull, lt } from 'drizzle-orm';
import { schema } from '@store/db';
import { expireBatch, type DbTx } from '../lib/inventory';
import { storeDate } from '../lib/inventory-rules';
import type { JobLogger } from './index';
import { startLockedInterval } from './locked-interval';

/**
 * Lots past their expiry date (a store calendar day earlier than today) move from available to
 * unavailable with one 'expire' movement each, and get `expired_at` so it happens once per lot.
 * Hourly, so a lot is off sale within an hour of store midnight. Units of the lot already
 * reserved by open orders stay committed (see expireBatch).
 */
export async function expireDueBatches(
  tx: DbTx,
  today: string = storeDate(),
): Promise<{ lots: number; units: number; failed: { batchId: string; error: unknown }[] }> {
  const due = await tx
    .select({ id: schema.inventoryBatches.id })
    .from(schema.inventoryBatches)
    .where(
      and(
        isNull(schema.inventoryBatches.expiredAt),
        isNotNull(schema.inventoryBatches.expiryDate),
        lt(schema.inventoryBatches.expiryDate, today),
      ),
    )
    .orderBy(asc(schema.inventoryBatches.expiryDate), asc(schema.inventoryBatches.id))
    .limit(200);

  let lots = 0;
  let units = 0;
  const failed: { batchId: string; error: unknown }[] = [];
  for (const { id } of due) {
    try {
      const result = await tx.transaction((sp) => expireBatch(sp, id, { referenceType: 'system' }));
      if (!result) continue;
      lots += 1;
      units += result.moved;
    } catch (error) {
      failed.push({ batchId: id, error });
    }
  }
  return { lots, units, failed };
}

export function startBatchExpiry(log: JobLogger): void {
  startLockedInterval({
    name: 'jobs:batch-expiry',
    everyMs: 60 * 60_000,
    initialDelayMs: 2 * 60_000,
    log,
    work: async (tx) => {
      const { lots, units, failed } = await expireDueBatches(tx);
      for (const f of failed) log.error({ msg: 'batch expiry failed', batchId: f.batchId, err: f.error });
      return lots ? `Batch expiry: ${lots} lot(s) expired, ${units} unit(s) moved to unavailable` : null;
    },
  });
}
