import { useState } from 'react';
import { CircleCheck, Inbox, PackageCheck, RotateCcw, TriangleExclamationPoint, Truck, type LucideIcon } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useReturns } from '../lib/queries';
import type { ReturnStatus } from '../lib/api';
import { TableCardSkeleton } from '../components/Skeleton';

const FILTERS: { label: string; q: string; icon: LucideIcon }[] = [
  { label: 'Needs action', q: 'requested', icon: TriangleExclamationPoint },
  { label: 'Approved', q: 'approved', icon: CircleCheck },
  { label: 'In transit', q: 'in_transit', icon: Truck },
  { label: 'Received', q: 'received', icon: PackageCheck },
  { label: 'Refunded', q: 'refunded', icon: RotateCcw },
  { label: 'All', q: '', icon: Inbox },
];

const inr = (p: number) => '₹' + Math.round(p / 100).toLocaleString('en-IN');

/** Reuses the shared badge palette: green = settled, amber = waiting on us, grey = closed. */
export function returnBadge(status: ReturnStatus): string {
  if (status === 'refunded' || status === 'received') return 'active';
  if (status === 'rejected' || status === 'cancelled') return 'archived';
  return 'draft';
}

export const REASON_LABELS: Record<string, string> = {
  size_fit: 'Size / fit',
  damaged: 'Damaged',
  wrong_item: 'Wrong item',
  not_as_described: 'Not as described',
  quality: 'Quality',
  changed_mind: 'Changed mind',
  other: 'Other',
};

export default function Returns() {
  const [filter, setFilter] = useState('requested');
  const { data: items = [], isLoading: loading, error } = useReturns(filter);
  const nav = useNavigate();

  return (
    <>
      <div className="topbar">
        <h1>Returns</h1>
        <div className="filters" role="group" aria-label="Filter returns">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              className={`btn ${filter === f.q ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={filter === f.q}
              onClick={() => setFilter(f.q)}
            >
              <f.icon size={14} aria-hidden="true" />
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {error && <div className="err">{String(error)}</div>}
      {loading ? (
        <TableCardSkeleton headers={['Order', 'Customer', 'Reason', 'Status', 'AWB']} rows={6} />
      ) : items.length === 0 ? (
        <p className="muted">
          {filter === 'requested' ? 'No returns waiting on you.' : 'Nothing here.'}
        </p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Customer</th>
                <th>Reason</th>
                <th>Status</th>
                <th>AWB</th>
                <th>Refund</th>
                <th>Requested</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/returns/${r.id}`)}>
                  <td>
                    <b>{r.orderNumber}</b>
                    <div className="muted">{r.paymentMethod === 'cod' ? 'COD' : 'Prepaid'}</div>
                  </td>
                  <td>{r.customerName ?? '—'}</td>
                  <td>{REASON_LABELS[r.reason] ?? r.reason}</td>
                  <td>
                    <span className={`badge ${returnBadge(r.status)}`}>
                      {r.status.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td className="muted">{r.waybill ?? '—'}</td>
                  <td>{inr(r.refundAmount)}</td>
                  <td className="muted">{new Date(r.requestedAt).toLocaleDateString('en-IN')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
