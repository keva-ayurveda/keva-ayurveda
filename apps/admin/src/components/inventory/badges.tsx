import { useAuth } from '../../lib/auth';
import type { BatchState } from '../../lib/inventory-api';
import { expiryIn } from './format';

/**
 * Owner and manager may adjust, count, damage, write off, edit batches, change stock settings,
 * import and manage locations (`inventory.adjust`, `location.manage`). Staff may view, receive and
 * transfer. Deny by default: while the role is still loading, the manager controls stay hidden.
 */
export function useCanManageStock(): boolean {
  const { role } = useAuth();
  return role === 'owner' || role === 'manager';
}

/** Out / Low / In stock, on the admin's existing badge colours. */
export function StockBadge({ isOut, isLow }: { isOut: boolean; isLow: boolean }) {
  if (isOut) return <span className="badge failed">Out</span>;
  if (isLow) return <span className="badge draft">Low</span>;
  return <span className="badge active">In stock</span>;
}

const BATCH_BADGE: Record<BatchState, { cls: string; label: string }> = {
  ok: { cls: 'active', label: 'OK' },
  expiring: { cls: 'draft', label: 'Expiring' },
  expired: { cls: 'failed', label: 'Expired' },
};

export function BatchStateBadge({ state }: { state: BatchState }) {
  const b = BATCH_BADGE[state];
  return <span className={`badge ${b.cls}`}>{b.label}</span>;
}

/** Days to expiry, coloured by state. */
export function ExpiryDays({ days, state }: { days: number | null; state: BatchState }) {
  const cls = state === 'expired' ? 'stock-out' : state === 'expiring' ? 'stock-low' : '';
  return <span className={cls}>{expiryIn(days)}</span>;
}

export function TrackedTag() {
  return (
    <span className="inv-tag" title="Batch-tracked: stock is held in lots with batch numbers and dates">
      Batches
    </span>
  );
}
