import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Archive, CircleCheck, Copy, Layers, Package, PencilLine, Plus, Search, SearchX, Trash } from 'lucide-react';
import type { AdminProduct } from '../lib/api';
import { useDeleteProduct, useProducts } from '../lib/queries';
import { TableCardSkeleton } from '../components/Skeleton';
import EmptyState from '../components/EmptyState';
import { onRowControl } from '../lib/rows';

type StatusTab = 'all' | AdminProduct['status'];

const TABS: { key: StatusTab; label: string; icon: typeof Layers }[] = [
  { key: 'all', label: 'All', icon: Layers },
  { key: 'active', label: 'Active', icon: CircleCheck },
  { key: 'draft', label: 'Draft', icon: PencilLine },
  { key: 'archived', label: 'Archived', icon: Archive },
];

const HEADERS = ['Product', 'Status', 'Inventory', 'Type', 'Price', ''];

export default function Products() {
  const { data: items = [], isLoading: loading, error, refetch } = useProducts();
  const deleteProduct = useDeleteProduct();
  const [busyId, setBusyId] = useState('');
  const [tab, setTab] = useState<StatusTab>('all');
  const [q, setQ] = useState('');
  const nav = useNavigate();

  const counts = useMemo(() => {
    const c: Record<StatusTab, number> = { all: items.length, active: 0, draft: 0, archived: 0 };
    for (const p of items) c[p.status] += 1;
    return c;
  }, [items]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items.filter(
      (p) =>
        (tab === 'all' || p.status === tab) &&
        (!s ||
          p.title.toLowerCase().includes(s) ||
          p.handle.toLowerCase().includes(s) ||
          (p.productType ?? '').toLowerCase().includes(s) ||
          (p.vendor ?? '').toLowerCase().includes(s)),
    );
  }, [items, tab, q]);

  async function del(p: AdminProduct) {
    if (
      !confirm(
        `Delete “${p.title}”? This removes the product and its variants. Order history is kept.`,
      )
    )
      return;
    setBusyId(p.id);
    try {
      await deleteProduct.mutateAsync(p.id);
    } finally {
      setBusyId('');
    }
  }

  return (
    <>
      <div className="topbar">
        <h1>
          Products
          {!loading && items.length > 0 && <span className="topbar-count">{items.length}</span>}
        </h1>
        <div className="topbar-actions">
          <Link className="btn btn-primary" to="/products/new">
            <Plus size={16} aria-hidden="true" />
            New product
          </Link>
        </div>
      </div>
      {error && (
        <div className="err" role="alert">
          <span>Products could not be loaded. {String(error)}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
      {deleteProduct.error && (
        <div className="err" role="alert">
          {String(deleteProduct.error)}
        </div>
      )}
      {loading ? (
        <TableCardSkeleton headers={HEADERS} rows={7} />
      ) : items.length === 0 ? (
        !error && (
          <EmptyState
            card
            icon={Package}
            title="No products yet"
            action={
              <Link className="btn btn-primary" to="/products/new">
                <Plus size={16} aria-hidden="true" />
                Add your first product
              </Link>
            }
          >
            Add a product with its variants, prices and images. It stays a draft until you set it
            active.
          </EmptyState>
        )
      ) : (
        <div className="card">
          <div className="card-toolbar">
            <div className="filters" role="group" aria-label="Filter by status">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className={`btn ${tab === t.key ? 'btn-primary' : 'btn-ghost'}`}
                  aria-pressed={tab === t.key}
                  onClick={() => setTab(t.key)}
                >
                  <t.icon size={14} aria-hidden="true" />
                  {t.label}
                  <span className="filter-count">{counts[t.key]}</span>
                </button>
              ))}
            </div>
            <label className="search-field">
              <Search size={15} aria-hidden="true" />
              <input
                className="input"
                type="search"
                aria-label="Search products"
                placeholder="Search by title, handle, type or vendor"
                maxLength={100}
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
          </div>
          {shown.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No products match"
              action={
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setQ('');
                    setTab('all');
                  }}
                >
                  Clear filters
                </button>
              }
            >
              Try another search, or show every status.
            </EmptyState>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Status</th>
                    <th>Inventory</th>
                    <th>Type</th>
                    <th className="num">Price</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((p) => (
                    <tr
                      key={p.id}
                      className="row-link"
                      onClick={(e) => {
                        if (!onRowControl(e)) nav(`/products/${p.id}`);
                      }}
                    >
                      <td>
                        <Link className="row-title" to={`/products/${p.id}`}>
                          {p.title}
                        </Link>
                        <div className="muted">{p.handle}</div>
                      </td>
                      <td>
                        <span className={`badge ${p.status}`}>{p.status}</span>
                      </td>
                      <td>
                        <span
                          className={
                            p.available <= 0 ? 'stock-out' : p.available < 10 ? 'stock-low' : ''
                          }
                        >
                          {p.available <= 0 ? 'Out of stock' : `${p.available} in stock`}
                        </span>
                        <div className="muted">
                          {p.variantCount} variant{p.variantCount === 1 ? '' : 's'}
                        </div>
                      </td>
                      <td>{p.productType || <span className="muted">—</span>}</td>
                      <td className="num">₹{Math.round(p.priceAmount / 100).toLocaleString('en-IN')}</td>
                      <td>
                        <div className="row-actions on-hover">
                          <Link
                            className="icon-btn"
                            to={`/products/new?from=${p.id}`}
                            aria-label={`Duplicate ${p.title}`}
                            title="Duplicate: start a new product prefilled from this one"
                          >
                            <Copy size={16} aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            className="icon-btn danger"
                            disabled={busyId === p.id}
                            onClick={() => del(p)}
                            aria-label={`Delete ${p.title}`}
                            title="Delete"
                          >
                            {busyId === p.id ? (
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
          {shown.length > 0 && shown.length < items.length && (
            <div className="table-foot">
              Showing {shown.length} of {items.length} products
            </div>
          )}
        </div>
      )}
    </>
  );
}
