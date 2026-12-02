import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOrders } from '../lib/queries';
import { TableCardSkeleton } from '../components/Skeleton';

const COLS = ['Order', 'Customer', 'Method', 'Payment', 'Delivery', 'Total'];

const FILTERS: { label: string; q: string }[] = [
  { label: 'All', q: '' },
  { label: 'Awaiting payment', q: '?payment=pending' },
  { label: 'COD pending', q: '?payment=cod_pending' },
  { label: 'Paid', q: '?payment=paid' },
  { label: 'Cancelled', q: '?status=cancelled' },
];

export function payBadge(status: string): string {
  if (status === 'paid') return 'active';
  if (status === 'pending' || status === 'cod_pending') return 'draft';
  return 'archived';
}

export default function Orders() {
  const [filter, setFilter] = useState('');
  const { data: items = [], isLoading: loading, error } = useOrders(filter);
  const nav = useNavigate();

  return (
    <>
      <div className="topbar">
        <h1>Orders</h1>
        <div className="filters">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              className={`btn ${filter === f.q ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => setFilter(f.q)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {error && <div className="err">{String(error)}</div>}
      {loading ? (
        <TableCardSkeleton headers={COLS} rows={7} />
      ) : items.length === 0 ? (
        <p className="muted">No orders yet.</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                {COLS.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((o) => (
                <tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => nav(`/orders/${o.id}`)}>
                  <td>
                    <b>{o.orderNumber}</b>
                    <div className="muted">
                      {new Date(o.createdAt).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </td>
                  <td>{o.phone || o.email || '—'}</td>
                  <td>{o.paymentMethod === 'cod' ? 'COD' : 'Prepaid'}</td>
                  <td>
                    <span className={`badge ${payBadge(o.paymentStatus)}`}>
                      {o.paymentStatus.replace(/_/g, ' ')}
                    </span>
                  </td>
                  <td>{o.deliveryStatus.replace(/_/g, ' ')}</td>
                  <td className="tabular">
                    ₹{Math.round(o.totalAmount / 100).toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
