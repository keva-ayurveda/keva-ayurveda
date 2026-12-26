import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Copy, LibraryBig, Plus, Search, SearchX, Trash } from 'lucide-react';
import { useCollections, useDeleteCollection, useSetCollectionPublished } from '../lib/queries';
import { TableCardSkeleton } from '../components/Skeleton';
import EmptyState from '../components/EmptyState';
import { onRowControl } from '../lib/rows';

export interface AdminCollectionRow {
  id: string;
  title: string;
  handle: string;
  description: string | null;
  isFeatured: boolean;
  publishedAt: string | null;
  productCount: number;
}

export default function Collections() {
  const { data: items = [], isLoading: loading, error, refetch } = useCollections<AdminCollectionRow[]>();
  const deleteCollection = useDeleteCollection();
  const setPublished = useSetCollectionPublished();
  // The row whose switch is saving, so a second tap can't race the first.
  const savingId = setPublished.isPending ? setPublished.variables?.id : undefined;
  const [busyId, setBusyId] = useState('');
  const [q, setQ] = useState('');
  const nav = useNavigate();

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return items;
    return items.filter((c) => c.title.toLowerCase().includes(s) || c.handle.toLowerCase().includes(s));
  }, [items, q]);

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
        <h1>
          Collections
          {!loading && items.length > 0 && <span className="topbar-count">{items.length}</span>}
        </h1>
        <div className="topbar-actions">
          <Link className="btn btn-primary" to="/collections/new">
            <Plus size={16} aria-hidden="true" />
            Add collection
          </Link>
        </div>
      </div>
      {error && (
        <div className="err" role="alert">
          <span>Collections could not be loaded. {String(error)}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
      {setPublished.error && (
        <div className="err" role="alert">
          The change wasn’t saved. {String(setPublished.error)}
        </div>
      )}
      {deleteCollection.error && (
        <div className="err" role="alert">
          {String(deleteCollection.error)}
        </div>
      )}
      {loading ? (
        <TableCardSkeleton headers={['Title', 'Products', 'Store', 'Featured', '']} rows={6} />
      ) : items.length === 0 ? (
        !error && (
          <EmptyState
            card
            icon={LibraryBig}
            title="No collections yet"
            action={
              <Link className="btn btn-primary" to="/collections/new">
                <Plus size={16} aria-hidden="true" />
                Create a collection
              </Link>
            }
          >
            Collections group products for the storefront menu and landing pages, such as a range
            or a season.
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
                aria-label="Search collections"
                placeholder="Search by title or handle"
                maxLength={100}
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
          </div>
          {shown.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No collections match"
              action={
                <button type="button" className="btn" onClick={() => setQ('')}>
                  Clear search
                </button>
              }
            >
              Nothing matches “{q.trim()}”.
            </EmptyState>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th className="num">Products</th>
                    <th>Store</th>
                    <th>Featured</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((c) => (
                    <tr
                      key={c.id}
                      className="row-link"
                      onClick={(e) => {
                        if (!onRowControl(e)) nav(`/collections/${c.id}`);
                      }}
                    >
                      <td>
                        <Link className="row-title" to={`/collections/${c.id}`}>
                          {c.title}
                        </Link>
                        <div className="muted">{c.handle}</div>
                      </td>
                      <td className="num">{c.productCount}</td>
                      <td>
                        {/* Saves on tap; the same switch as on the collection's own page. */}
                        <div className="store-toggle">
                          <button
                            type="button"
                            role="switch"
                            className="switch"
                            aria-checked={!!c.publishedAt}
                            aria-busy={savingId === c.id || undefined}
                            disabled={savingId === c.id}
                            aria-label={`Show ${c.title} in the store`}
                            onClick={() => setPublished.mutate({ id: c.id, published: !c.publishedAt })}
                          >
                            <span className="switch-thumb" />
                          </button>
                          <span className={c.publishedAt ? 'store-on' : 'muted'} aria-hidden="true">
                            {c.publishedAt ? 'Live' : 'Hidden'}
                          </span>
                        </div>
                      </td>
                      <td>
                        {c.isFeatured ? (
                          <span className="badge active">Featured</span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <div className="row-actions on-hover">
                          <Link
                            className="icon-btn"
                            to={`/collections/new?from=${c.id}`}
                            aria-label={`Duplicate ${c.title}`}
                            title="Duplicate: start a new collection prefilled from this one"
                          >
                            <Copy size={16} aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            className="icon-btn danger"
                            disabled={busyId === c.id}
                            onClick={() => del(c)}
                            aria-label={`Delete ${c.title}`}
                            title="Delete"
                          >
                            {busyId === c.id ? (
                              <span className="spin" aria-hidden="true" />
                            ) : (
                              <Trash size={16} aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </td>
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
