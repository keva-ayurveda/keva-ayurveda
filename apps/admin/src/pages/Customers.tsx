import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCustomers } from '../lib/queries';
import { TableCardSkeleton } from '../components/Skeleton';

const inr = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;

export default function Customers() {
  const { data: items = [], isLoading: loading, error: err } = useCustomers();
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
        <h1>Customers</h1>
        {!loading && items.length > 0 && (
          <span className="muted">
            {items.length} customer{items.length === 1 ? '' : 's'}
          </span>
        )}
      </div>
      {err && <div className="err">{String(err)}</div>}

      <div className="field" style={{ marginBottom: 16 }}>
        <input
          className="input"
          placeholder="Search customers by name, email or location"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>

      {loading ? (
        <TableCardSkeleton headers={['Customer name', 'Email subscription', 'Location', 'Orders', 'Amount spent']} rows={7} />
      ) : filtered.length === 0 ? (
        <p className="muted">
          {items.length === 0 ? 'No customers yet.' : 'No customers match your search.'}
        </p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Customer name</th>
                <th>Email subscription</th>
                <th>Location</th>
                <th style={{ textAlign: 'right' }}>Orders</th>
                <th style={{ textAlign: 'right' }}>Amount spent</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr
                  key={c.id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => nav(`/customers/${c.id}`)}
                >
                  <td>
                    <b>{c.name}</b>
                    {c.email && c.email !== c.name && <div className="muted">{c.email}</div>}
                  </td>
                  <td>
                    <span className={`badge ${c.marketingOptIn ? 'active' : 'archived'}`}>
                      {c.marketingOptIn ? 'Subscribed' : 'Not subscribed'}
                    </span>
                  </td>
                  <td>{c.location || '—'}</td>
                  <td className="tabular" style={{ textAlign: 'right' }}>
                    {c.ordersCount}
                  </td>
                  <td className="tabular" style={{ textAlign: 'right' }}>
                    {inr(c.amountSpent)}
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
