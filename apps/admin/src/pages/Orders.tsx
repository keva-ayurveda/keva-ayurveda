import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Ban, Banknote, CircleCheck, Clock, Inbox, Receipt, Search, SearchX } from 'lucide-react';
import { useOrders } from '../lib/queries';
import { TableSkeleton } from '../components/Skeleton';
import EmptyState from '../components/EmptyState';
import { deliveryBadge, statusLabel } from '../lib/status';
import { onRowControl } from '../lib/rows';
import { keepMeridiem } from '../components/inventory/format';

const COLS = ['Order', 'Customer', 'Method', 'Payment', 'Delivery', 'Total'];

const FILTERS: { label: string; q: string; icon: typeof Inbox }[] = [
  { label: 'All', q: '', icon: Inbox },
  { label: 'Awaiting payment', q: '?payment=pending', icon: Clock },
  { label: 'COD pending', q: '?payment=cod_pending', icon: Banknote },
  { label: 'Paid', q: '?payment=paid', icon: CircleCheck },
  { label: 'Cancelled', q: '?status=cancelled', icon: Ban },
];

export function payBadge(status: string): string {
  if (status === 'paid') return 'active';
  if (status === 'pending' || status === 'cod_pending') return 'draft';
  return 'archived';
}

const when = (iso: string) =>
  keepMeridiem(new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }));

export default function Orders() {
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');
  const { data: items = [], isLoading: loading, error, refetch } = useOrders(filter);
  const nav = useNavigate();

  // Search narrows the orders already loaded for the chosen filter; it does not query the API.
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter(
      (o) =>
        o.orderNumber.toLowerCase().includes(s) ||
        (o.phone ?? '').toLowerCase().includes(s) ||
        (o.email ?? '').toLowerCase().includes(s),
    );
  }, [items, q]);

  const current = FILTERS.find((f) => f.q === filter) ?? FILTERS[0]!;

  return (
    <>
      <div className="topbar">
        <h1>Orders</h1>
      </div>
      {error && (
        <div className="err" role="alert">
          <span>Orders could not be loaded. {String(error)}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
      <div className="card">
        <div className="card-toolbar">
          <div className="filters" role="group" aria-label="Filter orders">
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
          <label className="search-field">
            <Search size={15} aria-hidden="true" />
            <input
              className="input"
              type="search"
              aria-label="Search orders"
              placeholder="Order number, phone or email"
              maxLength={100}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
          {!loading && items.length > 0 && (
            <span className="toolbar-meta">
              {shown.length === items.length ? items.length : `${shown.length} of ${items.length}`} order
              {items.length === 1 ? '' : 's'}
            </span>
          )}
        </div>
        {loading ? (
          <table aria-busy="true">
            <thead>
              <tr>
                {COLS.map((c) => (
                  <th key={c}>{c}</th>
                ))}
              </tr>
            </thead>
            <TableSkeleton cols={COLS.length} rows={7} />
          </table>
        ) : items.length === 0 ? (
          !error && (
            <EmptyState icon={Receipt} title={filter ? `No orders in “${current.label}”` : 'No orders yet'}>
              {filter
                ? 'Orders show up here as soon as one matches this filter.'
                : 'Orders placed on the storefront appear here, newest first.'}
            </EmptyState>
          )
        ) : shown.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No orders match"
            action={
              <button type="button" className="btn" onClick={() => setQ('')}>
                Clear search
              </button>
            }
          >
            Nothing in “{current.label}” matches “{q.trim()}”.
          </EmptyState>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {COLS.map((c) => (
                    <th key={c} className={c === 'Total' ? 'num' : undefined}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((o) => (
                  <tr
                    key={o.id}
                    className="row-link"
                    onClick={(e) => {
                      if (!onRowControl(e)) nav(`/orders/${o.id}`);
                    }}
                  >
                    <td>
                      <Link className="row-title tabular" to={`/orders/${o.id}`}>
                        {o.orderNumber}
                      </Link>
                      <div className="muted">{when(o.createdAt)}</div>
                    </td>
                    <td>{o.phone || o.email || <span className="muted">—</span>}</td>
                    <td>{o.paymentMethod === 'cod' ? 'COD' : 'Prepaid'}</td>
                    <td>
                      <span className={`badge ${payBadge(o.paymentStatus)}`}>
                        {statusLabel(o.paymentStatus)}
                      </span>
                    </td>
                    <td>
                      <span className={`badge ${deliveryBadge(o.deliveryStatus)}`}>
                        {statusLabel(o.deliveryStatus)}
                      </span>
                    </td>
                    <td className="num">₹{Math.round(o.totalAmount / 100).toLocaleString('en-IN')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

