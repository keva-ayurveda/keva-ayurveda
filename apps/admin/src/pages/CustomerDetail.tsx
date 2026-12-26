import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useCustomer } from '../lib/queries';
import { payBadge } from './Orders';
import { DetailSkeleton } from '../components/Skeleton';
import { keepMeridiem } from '../components/inventory/format';

const inr = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;

export default function CustomerDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { data: customer, error: err } = useCustomer(id);

  if (!customer) {
    return (
      <>
        <div className="topbar">
          <h1>Customer</h1>
          <Link className="btn btn-ghost btn-icon" to="/customers" aria-label="Back to Customers" title="Back to Customers">
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
        </div>
        {err ? <div className="err">{String(err)}</div> : <DetailSkeleton />}
      </>
    );
  }

  const defaultAddress = customer.addresses.find((a) => a.isDefault) ?? customer.addresses[0];

  return (
    <>
      <div className="topbar">
        <h1>
          {customer.name}{' '}
          <span className={`badge ${customer.marketingOptIn ? 'active' : 'archived'}`}>
            {customer.marketingOptIn ? 'Subscribed' : 'Not subscribed'}
          </span>
        </h1>
        <Link className="btn btn-ghost btn-icon" to="/customers" aria-label="Back to Customers" title="Back to Customers">
          <ArrowLeft size={16} aria-hidden="true" />
        </Link>
      </div>
      {err && <div className="err">{String(err)}</div>}

      <div className="detail-grid">
        <div>
          <div className="card" style={{ padding: 20 }}>
            <h3 style={{ marginTop: 0 }}>
              Orders ({customer.ordersCount}) · {inr(customer.amountSpent)} lifetime
            </h3>
            {customer.orders.length === 0 ? (
              <p className="muted">No orders yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Method</th>
                    <th>Payment</th>
                    <th>Delivery</th>
                    <th style={{ textAlign: 'right' }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {customer.orders.map((o) => (
                    <tr
                      key={o.id}
                      style={{ cursor: 'pointer' }}
                      onClick={() => nav(`/orders/${o.id}`)}
                    >
                      <td>
                        <b>{o.orderNumber}</b>
                        <div className="muted">
                          {keepMeridiem(new Date(o.createdAt).toLocaleString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          }))}
                        </div>
                      </td>
                      <td>{o.paymentMethod === 'cod' ? 'COD' : 'Prepaid'}</td>
                      <td>
                        <span className={`badge ${payBadge(o.paymentStatus)}`}>
                          {o.paymentStatus.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td>{o.deliveryStatus.replace(/_/g, ' ')}</td>
                      <td className="tabular" style={{ textAlign: 'right' }}>
                        {inr(o.totalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div>
          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <h3 style={{ marginTop: 0 }}>Contact</h3>
            <p className="muted" style={{ margin: 0 }}>
              {customer.email && (
                <>
                  {customer.email}
                  <br />
                </>
              )}
              {customer.phone || '—'}
              <br />
              Customer since{' '}
              {new Date(customer.createdAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              })}
            </p>
          </div>

          <div className="card" style={{ padding: 20 }}>
            <h3 style={{ marginTop: 0 }}>Addresses</h3>
            {customer.addresses.length === 0 ? (
              <p className="muted">No saved addresses.</p>
            ) : (
              customer.addresses.map((a) => (
                <div
                  key={a.id}
                  style={{
                    marginBottom: 12,
                    paddingBottom: 12,
                    borderBottom: '1px solid var(--border)',
                  }}
                >
                  <p className="muted" style={{ margin: 0 }}>
                    <b style={{ color: 'var(--ink)' }}>{a.name}</b>
                    {a.isDefault && (
                      <span className="badge active" style={{ marginLeft: 8 }}>
                        default
                      </span>
                    )}
                    <br />
                    {a.line1}
                    {a.line2 ? `, ${a.line2}` : ''}
                    <br />
                    {a.city}, {a.state} — {a.pincode}
                    <br />
                    {a.phone}
                  </p>
                </div>
              ))
            )}
            {!defaultAddress && customer.orders.length > 0 && (
              <p className="muted">Shipping details are on each order.</p>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
