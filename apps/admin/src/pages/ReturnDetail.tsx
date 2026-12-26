import { useEffect, useState, type CSSProperties } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useReturn, useReturnAction } from '../lib/queries';
import { useAuth } from '../lib/auth';
import { REASON_LABELS, returnBadge } from './Returns';
import { DetailSkeleton } from '../components/Skeleton';

const inr = (p: number) => '₹' + Math.round(p / 100).toLocaleString('en-IN');

/** A customer photo with its view link, signed by the API for 5 minutes (lib/returns.ts). */
interface ReturnPhoto {
  path: string;
  url: string | null;
}

/** Refetch the return before the photo links expire, so an open page keeps working. */
const PHOTO_REFRESH_MS = 4 * 60_000;

const thumb: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 104,
  height: 104,
  borderRadius: 'var(--r-sm)',
  overflow: 'hidden',
  border: '1px solid var(--line)',
  background: 'var(--paper)',
  fontSize: 12,
  textAlign: 'center',
};

function PhotoStrip({ photos, orderNumber }: { photos: ReturnPhoto[]; orderNumber: string | null }) {
  return (
    <div className="card" style={{ padding: 20, marginBottom: 16 }}>
      <h3 style={{ marginTop: 0 }}>Photos from the customer</h3>
      <ul style={{ display: 'flex', gap: 10, flexWrap: 'wrap', listStyle: 'none', margin: 0, padding: 0 }}>
        {photos.map((p, i) => {
          const label = `Customer photo ${i + 1} of ${photos.length}${orderNumber ? `, order ${orderNumber}` : ''}`;
          // Most browsers cannot draw HEIC inline; offer it as a link to open or download instead.
          const heic = p.path.toLowerCase().endsWith('.heic');
          return (
            <li key={p.path}>
              {!p.url ? (
                <span style={thumb} className="muted" role="img" aria-label={`${label}, unavailable`}>
                  Unavailable
                </span>
              ) : heic ? (
                <a href={p.url} target="_blank" rel="noopener noreferrer" style={thumb}>
                  <span aria-hidden="true">
                    HEIC photo
                    <br />
                    Open
                  </span>
                  <span className="sr-only">{label} (HEIC, opens in a new tab)</span>
                </a>
              ) : (
                <a href={p.url} target="_blank" rel="noopener noreferrer" style={thumb}>
                  <img
                    src={p.url}
                    alt={label}
                    loading="lazy"
                    decoding="async"
                    width={104}
                    height={104}
                    style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                  <span className="sr-only"> (opens full size in a new tab)</span>
                </a>
              )}
            </li>
          );
        })}
      </ul>
      <p className="muted" style={{ fontSize: 12.5, margin: '10px 0 0' }}>
        Select a photo to open it full size.
      </p>
    </div>
  );
}

/** api.ts throws `Error("409: {json}")` — pull the error code back out for a readable message. */
function errorCode(e: unknown): string | null {
  const match = /^\d+:\s*(\{.*\})$/s.exec(e instanceof Error ? e.message : String(e));
  if (!match?.[1]) return null;
  try {
    return (JSON.parse(match[1]) as { error?: string }).error ?? null;
  } catch {
    return null;
  }
}

export default function ReturnDetail() {
  const { id } = useParams();
  const { role } = useAuth();
  const canRefund = role === 'owner' || role === 'manager';
  const { data: ret, error: loadError, refetch } = useReturn(id);
  const action = useReturnAction(id);

  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [note, setNote] = useState('');
  const [damaged, setDamaged] = useState<Set<string>>(new Set());

  const photos = (ret as { photoUrls?: ReturnPhoto[] } | undefined)?.photoUrls ?? [];
  const hasPhotos = photos.length > 0;
  useEffect(() => {
    if (!hasPhotos) return;
    const timer = setInterval(() => void refetch(), PHOTO_REFRESH_MS);
    return () => clearInterval(timer);
  }, [hasPhotos, refetch]);

  const busy = action.isPending;

  async function run(name: string, body: unknown, done: string) {
    setErr('');
    setOk('');
    try {
      const res = (await action.mutateAsync({ action: name, body })) as {
        waybill?: string;
        bookingError?: string | null;
        needsReconciliation?: boolean;
      };
      if (name === 'approve') {
        if (res.waybill) setOk(`Approved · reverse pickup booked, AWB ${res.waybill}`);
        else if (res.bookingError)
          setErr(`Approved, but the carrier booking failed — arrange pickup manually. ${res.bookingError}`);
        else setOk('Approved · arrange pickup manually (no shipping carrier is set up).');
        return;
      }
      if (name === 'refund' && res.needsReconciliation) {
        setErr('Refund recorded, but the gateway call failed — it will reconcile via webhook or retry.');
        return;
      }
      setOk(done);
    } catch (e) {
      const code = errorCode(e);
      const messages: Record<string, string> = {
        not_pending: 'This return has already been actioned.',
        not_rejectable: 'This return can no longer be rejected.',
        already_received: 'This return was already received.',
        not_receivable: 'This return was rejected or cancelled.',
        not_received: 'Mark the goods received before refunding.',
        forbidden: 'Refunds are owner/manager only.',
      };
      setErr(code ? (messages[code] ?? code) : String(e));
    }
  }

  function toggleDamaged(itemId: string) {
    setDamaged((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  if (!ret) {
    return (
      <>
        <div className="topbar">
          <h1>Return</h1>
        </div>
        {loadError ? <div className="err">{String(loadError)}</div> : <DetailSkeleton />}
      </>
    );
  }

  const addr = ret.pickupAddress ?? {};
  const isPending = ret.status === 'requested';
  const canReject = ret.status === 'requested' || ret.status === 'approved';
  const canReceive = ['approved', 'pickup_scheduled', 'in_transit'].includes(ret.status);
  const canIssueRefund = ret.status === 'received';

  return (
    <>
      <div className="topbar">
        <h1>
          Return · {ret.orderNumber}{' '}
          <span className={`badge ${returnBadge(ret.status)}`}>{ret.status.replace(/_/g, ' ')}</span>
        </h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <Link className="btn btn-ghost" to={`/orders/${ret.orderId}`}>
            View order
          </Link>
          <Link className="btn btn-ghost btn-icon" to="/returns" aria-label="Back to Returns" title="Back to Returns">
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}
      {ok && <div className="ok">{ok}</div>}

      <div className="detail-grid">
        <div>
          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <h3 style={{ marginTop: 0 }}>Items</h3>
            <table>
              <tbody>
                {ret.items.map((i) => (
                  <tr key={i.id}>
                    <td>
                      {i.productTitle}
                      <div className="muted">
                        {i.variantTitle}
                        {i.sku ? ` · ${i.sku}` : ''}
                      </div>
                    </td>
                    <td>×{i.quantity}</td>
                    <td>{inr(i.refundAmount)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {ret.status === 'received' || ret.status === 'refunded' ? (
                        <span className={`badge ${i.restocked ? 'active' : 'archived'}`}>
                          {i.restocked ? 'restocked' : 'not restocked'}
                        </span>
                      ) : canReceive ? (
                        <label className="muted" style={{ fontSize: 13, cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={damaged.has(i.id)}
                            onChange={() => toggleDamaged(i.id)}
                            style={{ marginRight: 6 }}
                          />
                          Damaged
                        </label>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p style={{ marginBottom: 0, textAlign: 'right' }}>
              <b>Refund due: {inr(ret.refundAmount)}</b>
            </p>
          </div>

          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <h3 style={{ marginTop: 0 }}>Reason</h3>
            <p style={{ margin: 0 }}>
              <b>{REASON_LABELS[ret.reason] ?? ret.reason}</b>
            </p>
            {ret.comment && <p className="muted" style={{ marginBottom: 0 }}>“{ret.comment}”</p>}
            {ret.staffNote && (
              <p className="muted" style={{ marginBottom: 0 }}>
                Staff note: {ret.staffNote}
              </p>
            )}
          </div>

          {hasPhotos && <PhotoStrip photos={photos} orderNumber={ret.orderNumber} />}
        </div>

        <div>
          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <h3 style={{ marginTop: 0 }}>Pickup from</h3>
            <p className="muted" style={{ margin: 0 }}>
              {addr.name}
              <br />
              {addr.line1}
              {addr.line2 ? `, ${addr.line2}` : ''}
              <br />
              {addr.city}, {addr.state} — {addr.pincode}
              <br />
              {addr.phone}
            </p>
            {ret.waybill && (
              <p style={{ marginBottom: 0 }}>
                {ret.carrier}: <b>{ret.waybill}</b>
                {ret.trackingUrl && (
                  <>
                    {' · '}
                    <a href={ret.trackingUrl} target="_blank" rel="noreferrer">
                      Track
                    </a>
                  </>
                )}
              </p>
            )}
          </div>

          <div className="card" style={{ padding: 20, marginBottom: 16 }}>
            <h3 style={{ marginTop: 0 }}>Actions</h3>
            {(canReject || canReceive) && (
              <div className="field">
                <label>Note (optional)</label>
                <input
                  className="input"
                  maxLength={2000}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Visible to staff only"
                />
              </div>
            )}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {isPending && (
                <button
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => run('approve', {}, 'Return approved')}
                >
                  Approve &amp; book pickup
                </button>
              )}
              {canReceive && (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() =>
                    run(
                      'receive',
                      { damagedItemIds: [...damaged], note: note.trim() || undefined },
                      `Marked received · ${ret.items.length - damaged.size} restocked`,
                    )
                  }
                >
                  Mark received &amp; restock
                </button>
              )}
              {canIssueRefund && (
                <button
                  className="btn btn-primary"
                  disabled={busy || !canRefund}
                  title={canRefund ? undefined : 'Owner or manager only'}
                  onClick={() => {
                    if (confirm(`Refund ${inr(ret.refundAmount)} to the customer?`)) {
                      void run('refund', {}, `Refunded ${inr(ret.refundAmount)}`);
                    }
                  }}
                >
                  Refund {inr(ret.refundAmount)}
                </button>
              )}
              {canReject && (
                <button
                  className="btn btn-danger"
                  disabled={busy}
                  onClick={() => {
                    if (confirm('Reject this return request?')) {
                      void run('reject', { note: note.trim() || undefined }, 'Return rejected');
                    }
                  }}
                >
                  Reject
                </button>
              )}
            </div>
            {canReceive && damaged.size > 0 && (
              <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
                {damaged.size} item(s) marked damaged — those won’t go back into sellable stock.
              </p>
            )}
          </div>

          <div className="card" style={{ padding: 20 }}>
            <h3 style={{ marginTop: 0 }}>Timeline</h3>
            <ul className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
              <li>Requested {new Date(ret.requestedAt).toLocaleString('en-IN')}</li>
              {ret.approvedAt && <li>Approved {new Date(ret.approvedAt).toLocaleString('en-IN')}</li>}
              {ret.pickedUpAt && <li>Picked up {new Date(ret.pickedUpAt).toLocaleString('en-IN')}</li>}
              {ret.receivedAt && <li>Received {new Date(ret.receivedAt).toLocaleString('en-IN')}</li>}
              {ret.closedAt && <li>Closed {new Date(ret.closedAt).toLocaleString('en-IN')}</li>}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
