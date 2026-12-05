import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { AdminProduct } from '../lib/api';
import { useDeleteProduct, useProducts } from '../lib/queries';
import { TableCardSkeleton } from '../components/Skeleton';

export default function Products() {
  const { data: items = [], isLoading: loading, error } = useProducts();
  const deleteProduct = useDeleteProduct();
  const [busyId, setBusyId] = useState('');
  const nav = useNavigate();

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
        <h1>Products</h1>
        <Link className="btn btn-primary" to="/products/new">
          + New product
        </Link>
      </div>
      {error && <div className="err">{String(error)}</div>}
      {deleteProduct.error && <div className="err">{String(deleteProduct.error)}</div>}
      {loading ? (
        <TableCardSkeleton headers={['Product', 'Status', 'Inventory', 'Type', 'Price', '']} rows={7} />
      ) : items.length === 0 ? (
        <p className="muted">No products yet. Create your first one.</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Status</th>
                <th>Inventory</th>
                <th>Type</th>
                <th>Price</th>
                <th style={{ width: 210 }} />
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td style={{ cursor: 'pointer' }} onClick={() => nav(`/products/${p.id}`)}>
                    {p.title}
                    <div className="muted">{p.handle}</div>
                  </td>
                  <td style={{ cursor: 'pointer' }} onClick={() => nav(`/products/${p.id}`)}>
                    <span className={`badge ${p.status}`}>{p.status}</span>
                  </td>
                  <td>
                    <span
                      className={
                        p.available <= 0 ? 'stock-out' : p.available < 10 ? 'stock-low' : ''
                      }
                    >
                      {p.available} in stock
                    </span>
                    <div className="muted">
                      for {p.variantCount} variant{p.variantCount === 1 ? '' : 's'}
                    </div>
                  </td>
                  <td>{p.productType || '—'}</td>
                  <td className="tabular">
                    ₹{Math.round(p.priceAmount / 100).toLocaleString('en-IN')}
                  </td>
                  <td>
                    <div className="row-actions">
                      <Link className="btn btn-ghost btn-sm" to={`/products/${p.id}`}>
                        Edit
                      </Link>
                      <Link
                        className="btn btn-ghost btn-sm"
                        to={`/products/new?from=${p.id}`}
                        title={`Start a new product prefilled from “${p.title}”`}
                      >
                        Duplicate
                      </Link>
                      <button
                        className="btn btn-danger btn-sm"
                        disabled={busyId === p.id}
                        onClick={() => del(p)}
                      >
                        {busyId === p.id ? '…' : 'Delete'}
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
