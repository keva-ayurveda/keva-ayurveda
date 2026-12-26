import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, SearchX, Users } from 'lucide-react';
import { useCustomers } from '../lib/queries';
import { TableCardSkeleton } from '../components/Skeleton';
import EmptyState from '../components/EmptyState';
import { onRowControl } from '../lib/rows';

const inr = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;

export default function Customers() {
  const { data: items = [], isLoading: loading, error: err, refetch } = useCustomers();
  const [q, setQ] = useState('');
  const nav = useNavigate();

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter(
      (c) =>
        c.name.toLowerCase().includes(s) ||
        (c.email ?? '').toLowerCase().includes(s) ||
        (c.location ?? '').toLowerCase().includes(s),
    );
  }, [items, q]);

  return (
    <>
      <div className="topbar">
        <h1>
          Customers
          {!loading && items.length > 0 && <span className="topbar-count">{items.length}</span>}
        </h1>
      </div>
      {err && (
        <div className="err" role="alert">
          <span>Customers could not be loaded. {String(err)}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}

      {loading ? (
        <TableCardSkeleton
          headers={['Customer name', 'Email subscription', 'Location', 'Orders', 'Amount spent']}
          rows={7}
        />
      ) : items.length === 0 ? (
        !err && (
          <EmptyState card icon={Users} title="No customers yet">
            Everyone who places an order or creates an account on the storefront is listed here,
            with their order count and total spend.
          </EmptyState>
        )
      ) : (
        <div className="card">
          <div className="card-toolbar">
            <label className="search-field">
              <Search size={15} aria-hidden="true" />
              <input
                className="input"
                type="search"
                aria-label="Search customers"
                placeholder="Search by name, email or location"
                maxLength={100}
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            {q.trim() && (
              <span className="toolbar-meta">
                {filtered.length} of {items.length}
              </span>
            )}
          </div>
          {filtered.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No customers match"
              action={
                <button type="button" className="btn" onClick={() => setQ('')}>
                  Clear search
                </button>
              }
            >
              Nobody matches “{q.trim()}”. Search looks at name, email and location.
            </EmptyState>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Customer name</th>
                    <th>Email subscription</th>
                    <th>Location</th>
                    <th className="num">Orders</th>
                    <th className="num">Amount spent</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((c) => (
                    <tr
                      key={c.id}
                      className="row-link"
                      onClick={(e) => {
                        if (!onRowControl(e)) nav(`/customers/${c.id}`);
                      }}
                    >
                      <td>
                        <Link className="row-title" to={`/customers/${c.id}`}>
                          {c.name}
                        </Link>
                        {c.email && c.email !== c.name && <div className="muted">{c.email}</div>}
                      </td>
                      <td>
                        <span className={`badge ${c.marketingOptIn ? 'active' : 'archived'}`}>
                          {c.marketingOptIn ? 'Subscribed' : 'Not subscribed'}
                        </span>
                      </td>
                      <td>{c.location || <span className="muted">—</span>}</td>
                      <td className="num">{c.ordersCount}</td>
                      <td className="num">{inr(c.amountSpent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </>
  );
}
