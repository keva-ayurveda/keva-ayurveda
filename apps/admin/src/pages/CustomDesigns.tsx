import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDesignAssets, useUpdateDesignAsset } from '../lib/queries';
import { placementLabel, type AdminDesignAsset } from '../lib/api';
import { TableCardSkeleton } from '../components/Skeleton';

const FILTERS: { label: string; q: string }[] = [
  { label: 'Needs review', q: 'pending' },
  { label: 'Approved', q: 'approved' },
  { label: 'Rejected', q: 'rejected' },
];

function statusBadge(status: AdminDesignAsset['status']): string {
  if (status === 'approved') return 'active';
  if (status === 'rejected') return 'archived';
  return 'draft';
}

function DesignRow({ d }: { d: AdminDesignAsset }) {
  const update = useUpdateDesignAsset();
  const busy = update.isPending;

  return (
    <tr>
      <td>
        {d.previewUrl ? (
          <a href={d.previewUrl} target="_blank" rel="noreferrer">
            <img
              src={d.previewUrl}
              alt={d.originalFilename ?? 'Custom design'}
              width={64}
              height={64}
              style={{ objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }}
            />
          </a>
        ) : (
          <span className="muted">Preview expired</span>
        )}
      </td>
      <td>
        <div className="muted" style={{ fontSize: 11 }}>
          {d.width}×{d.height}px
        </div>
        <div className="muted" style={{ fontSize: 11 }}>
          {new Date(d.createdAt).toLocaleDateString('en-IN')}
        </div>
      </td>
      <td>
        {d.orderNumber ? (
          <Link to={`/orders/${d.orderId}`}>{d.orderNumber}</Link>
        ) : (
          <span className="muted">No order yet</span>
        )}
        {d.variantTitle && <div className="muted">{d.variantTitle}</div>}
      </td>
      <td>{d.placement ? placementLabel(d.placement) : '—'}</td>
      <td>
        <span className={`badge ${statusBadge(d.status)}`}>{d.status}</span>
      </td>
      <td>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {d.status !== 'approved' && (
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={() => update.mutate({ id: d.id, status: 'approved' })}
            >
              Approve
            </button>
          )}
          {d.status !== 'rejected' && (
            <button
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => update.mutate({ id: d.id, status: 'rejected' })}
            >
              Reject
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

export default function CustomDesigns() {
  const [filter, setFilter] = useState('pending');
  const { data: items = [], isLoading: loading, error } = useDesignAssets(filter);

  return (
    <>
      <div className="topbar">
        <h1>Custom designs</h1>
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
        <TableCardSkeleton headers={['Design', 'Uploaded', 'Order', 'Placement', 'Status']} rows={6} />
      ) : items.length === 0 ? (
        <p className="muted">
          {filter === 'pending'
            ? 'Nothing waiting on you — every uploaded sticker has been reviewed.'
            : 'Nothing here.'}
        </p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Design</th>
                <th>Uploaded</th>
                <th>Order</th>
                <th>Placement</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((d) => (
                <DesignRow key={d.id} d={d} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
