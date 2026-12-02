import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCollections, useDeleteCollection } from '../lib/queries';
import { TableCardSkeleton } from '../components/Skeleton';

export interface AdminCollectionRow {
  id: string;
  title: string;
  handle: string;
  description: string | null;
  isFeatured: boolean;
  productCount: number;
}

export default function Collections() {
  const { data: items = [], isLoading: loading, error } = useCollections<AdminCollectionRow[]>();
  const deleteCollection = useDeleteCollection();
  const [busyId, setBusyId] = useState('');
  const nav = useNavigate();

  async function del(c: AdminCollectionRow) {
    if (
      !confirm(`Delete the “${c.title}” collection? Products stay; only the grouping is removed.`)
    )
      return;
    setBusyId(c.id);
    try {
      await deleteCollection.mutateAsync(c.id);
    } finally {
      setBusyId('');
    }
  }

  return (
    <>
      <div className="topbar">
        <h1>Collections</h1>
        <Link className="btn btn-primary" to="/collections/new">
          + Add collection
        </Link>
      </div>
      {(error || deleteCollection.error) && (
        <div className="err">{String(error || deleteCollection.error)}</div>
      )}
      {loading ? (
        <TableCardSkeleton headers={['Title', 'Products', 'Featured', '']} rows={6} />
      ) : items.length === 0 ? (
        <p className="muted">No collections yet. Create your first one.</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Products</th>
                <th>Featured</th>
                <th style={{ width: 210 }} />
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td style={{ cursor: 'pointer' }} onClick={() => nav(`/collections/${c.id}`)}>
                    <b>{c.title}</b>
                    <div className="muted">{c.handle}</div>
                  </td>
                  <td
                    className="tabular"
                    style={{ cursor: 'pointer' }}
                    onClick={() => nav(`/collections/${c.id}`)}
                  >
                    {c.productCount}
                  </td>
                  <td>{c.isFeatured ? <span className="badge active">featured</span> : '—'}</td>
                  <td>
                    <div className="row-actions">
                      <Link className="btn btn-ghost btn-sm" to={`/collections/${c.id}`}>
                        Edit
                      </Link>
                      <Link
                        className="btn btn-ghost btn-sm"
                        to={`/collections/new?from=${c.id}`}
                        title={`Start a new collection prefilled from “${c.title}”`}
                      >
                        Duplicate
                      </Link>
                      <button
                        className="btn btn-danger btn-sm"
                        disabled={busyId === c.id}
                        onClick={() => del(c)}
                      >
                        {busyId === c.id ? '…' : 'Delete'}
                      </button>
                    </div>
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
