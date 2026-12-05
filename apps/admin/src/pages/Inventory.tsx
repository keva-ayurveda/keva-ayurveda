import { Fragment, useEffect, useId, useState } from 'react';
import { Boxes, CircleCheck, PackageX, TrendingDown, X, type LucideIcon } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  downloadInventoryCsv,
  inventoryErrorMessage,
  SEARCH_MAX,
  useInventoryList,
  useInventorySettings,
  useLocations,
  type InventoryListParams,
  type InventoryRow,
  type StockStatus,
} from '../lib/inventory-api';
import { TableCardSkeleton } from '../components/Skeleton';
import { StockBadge, TrackedTag, useCanManageStock } from '../components/inventory/badges';
import { daysUntil, fmtDate, inrWhole, qty } from '../components/inventory/format';
import ImportDialog from '../components/inventory/ImportDialog';
import './inventory.css';

const COLS = ['Product', 'Status', 'On hand', 'Available', 'Committed', 'Unavailable', 'Next expiry', ''];

const TABS: { label: string; value: StockStatus; icon: LucideIcon }[] = [
  { label: 'All', value: 'all', icon: Boxes },
  { label: 'Low', value: 'low', icon: TrendingDown },
  { label: 'Out', value: 'out', icon: PackageX },
  { label: 'In stock', value: 'in_stock', icon: CircleCheck },
];

function isStatus(v: string | null): v is StockStatus {
  return v === 'all' || v === 'low' || v === 'out' || v === 'in_stock';
}

function isTracked(v: string | null): v is NonNullable<InventoryListParams['trackBatches']> {
  return v === '' || v === 'true' || v === 'false';
}

/** Stock list: every variant with its figures across locations, filters, CSV in and out. */
export default function Inventory() {
  const id = useId();
  const nav = useNavigate();
  const routerLocation = useLocation();
  const canManage = useCanManageStock();
  const [params, setParams] = useSearchParams();

  // Filters live in the URL so Back from a variant returns to the same view.
  const rawStatus = params.get('status');
  const status: StockStatus = isStatus(rawStatus) ? rawStatus : 'all';
  const locationId = params.get('location') ?? '';
  const rawTracked = params.get('batches') ?? '';
  const tracked = isTracked(rawTracked) ? rawTracked : '';
  const q = params.get('q') ?? '';

  function setParam(key: string, value: string) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value && !(key === 'status' && value === 'all')) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  }

  // Debounced: the URL (and so the query) follows the box 250 ms after typing stops.
  const [search, setSearch] = useState(q);
  useEffect(() => setSearch((s) => (s.trim() === q ? s : q)), [q]);
  useEffect(() => {
    if (search.trim() === q) return;
    const t = setTimeout(() => setParam('q', search.trim()), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const list = useInventoryList({ q, locationId, status, trackBatches: tracked });
  const { data: locations = [] } = useLocations();
  const { data: settings } = useInventorySettings();

  const [flash, setFlash] = useState<string>(
    () => (routerLocation.state as { flash?: string } | null)?.flash ?? '',
  );
  useEffect(() => {
    // Drop the one-time message from history so a reload does not show it again.
    if ((routerLocation.state as { flash?: string } | null)?.flash) {
      nav(`${routerLocation.pathname}${routerLocation.search}`, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [err, setErr] = useState('');
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [open, setOpen] = useState<Set<string>>(new Set());

  async function exportCsv() {
    setErr('');
    setExporting(true);
    try {
      await downloadInventoryCsv(locationId || undefined);
    } catch (e) {
      setErr(inventoryErrorMessage(e));
    } finally {
      setExporting(false);
    }
  }

  function toggle(variantId: string) {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(variantId)) next.delete(variantId);
      else next.add(variantId);
      return next;
    });
  }

  const pages = list.data?.pages ?? [];
  const items: InventoryRow[] = pages.flatMap((p) => p.items);
  const totals = pages[0]?.totals;
  const filtered = !!(q || locationId || tracked || status !== 'all');
  const warnDays = settings?.expiryWarningDays ?? 90;

  return (
    <>
      <div className="topbar">
        <h1>Inventory</h1>
        <div className="topbar-actions">
          <Link className="btn btn-ghost" to="/inventory/locations">
            Locations
          </Link>
          <Link className="btn btn-ghost" to="/inventory/batches">
            Batches
          </Link>
          <button type="button" className="btn" onClick={() => void exportCsv()} disabled={exporting}>
            {exporting ? 'Exporting…' : 'Export CSV'}
          </button>
          {canManage && (
            <button type="button" className="btn" onClick={() => setImporting(true)}>
              Import CSV
            </button>
          )}
          <Link className="btn btn-primary" to="/inventory/receive">
            Receive stock
          </Link>
        </div>
      </div>

      {flash && (
        <div className="ok inv-flash" role="status">
          <span>{flash}</span>
          <button type="button" className="inv-flash-x" aria-label="Dismiss message" onClick={() => setFlash('')}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}

      <div className="inv-stats" aria-busy={list.isLoading}>
        <Stat label="Variants" value={totals ? qty(totals.variants) : null} />
        <Stat
          label="Low stock"
          value={totals ? qty(totals.lowStock) : null}
          tone={totals && totals.lowStock > 0 ? 'low' : undefined}
          pressed={status === 'low'}
          onClick={() => setParam('status', status === 'low' ? 'all' : 'low')}
        />
        <Stat
          label="Out of stock"
          value={totals ? qty(totals.outOfStock) : null}
          tone={totals && totals.outOfStock > 0 ? 'out' : undefined}
          pressed={status === 'out'}
          onClick={() => setParam('status', status === 'out' ? 'all' : 'out')}
        />
        <Stat
          label="Expiring soon"
          value={totals ? qty(totals.expiringSoon) : null}
          tone={totals && totals.expiringSoon > 0 ? 'low' : undefined}
          to={`/inventory/batches${locationId ? `?location=${encodeURIComponent(locationId)}` : ''}`}
        />
        <Stat label="Stock value" value={totals ? inrWhole(totals.stockValueAmount) : null} />
      </div>

      <div className="inv-toolbar">
        <div className="inv-search">
          <label htmlFor={`${id}-q`} className="sr-only">
            Search by product, variant or SKU
          </label>
          <input
            id={`${id}-q`}
            className="input"
            type="search"
            placeholder="Search product, variant or SKU"
            maxLength={SEARCH_MAX}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <label htmlFor={`${id}-loc`} className="sr-only">
          Location
        </label>
        <select
          id={`${id}-loc`}
          className="inv-select"
          value={locationId}
          onChange={(e) => setParam('location', e.target.value)}
        >
          <option value="">All locations</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {l.name}
              {l.isActive ? '' : ' (inactive)'}
            </option>
          ))}
        </select>
        <label htmlFor={`${id}-trk`} className="sr-only">
          Batch tracking
        </label>
        <select
          id={`${id}-trk`}
          className="inv-select"
          value={tracked}
          onChange={(e) => setParam('batches', e.target.value)}
        >
          <option value="">Batch-tracked or not</option>
          <option value="true">Batch-tracked only</option>
          <option value="false">Not batch-tracked</option>
        </select>
        <div className="filters" role="group" aria-label="Stock status">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`btn ${status === t.value ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={status === t.value}
              onClick={() => setParam('status', t.value)}
            >
              <t.icon size={14} aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {list.error ? (
        <div className="err" role="alert">
          {inventoryErrorMessage(list.error)}
        </div>
      ) : list.isLoading ? (
        <TableCardSkeleton headers={COLS} rows={8} />
      ) : items.length === 0 ? (
        <div className="card inv-empty">
          {filtered ? (
            <>
              <p>No variants match these filters.</p>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  setSearch('');
                  setParams({}, { replace: true });
                }}
              >
                Clear filters
              </button>
            </>
          ) : (
            <>
              <p>No stock to show yet.</p>
              <p className="muted">Variants appear here once products exist. Receive stock to fill them.</p>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="card">
            <table className="inv-table">
              <thead>
                <tr>
                  {COLS.map((c, i) => (
                    <th key={i} className={i >= 2 && i <= 5 ? 'num' : undefined}>
                      {c || <span className="sr-only">Locations</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((r) => {
                  const expanded = open.has(r.variantId);
                  const subId = `${id}-sub-${r.variantId}`;
                  return (
                    <Fragment key={r.variantId}>
                      <tr className="row-link" onClick={() => nav(`/inventory/${r.variantId}`)}>
                        <td>
                          <Link
                            to={`/inventory/${r.variantId}`}
                            className="inv-title"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {r.productTitle}
                          </Link>
                          <div className="muted">
                            {[r.variantTitle, r.sku ? `SKU ${r.sku}` : null].filter(Boolean).join(' · ') || 'No SKU'}
                            {r.trackBatches && <TrackedTag />}
                            {r.productStatus !== 'active' && <span className="inv-tag">{r.productStatus}</span>}
                          </div>
                        </td>
                        <td>
                          <StockBadge isOut={r.isOut} isLow={r.isLow} />
                        </td>
                        <td className="num tabular">{qty(r.onHand)}</td>
                        <td className={`num tabular ${r.isOut ? 'stock-out' : r.isLow ? 'stock-low' : ''}`}>
                          {qty(r.available)}
                        </td>
                        <td className="num tabular">
                          {r.committed ? qty(r.committed) : <span className="muted">0</span>}
                        </td>
                        <td className="num tabular">
                          {r.unavailable ? qty(r.unavailable) : <span className="muted">0</span>}
                        </td>
                        <td>
                          <NextExpiry date={r.nextExpiry} tracked={r.trackBatches} warnDays={warnDays} />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-expanded={expanded}
                            aria-controls={expanded ? subId : undefined}
                            disabled={r.levels.length === 0}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle(r.variantId);
                            }}
                          >
                            {r.levels.length === 0
                              ? 'No locations'
                              : `${expanded ? 'Hide' : 'Show'} ${r.levels.length} location${r.levels.length === 1 ? '' : 's'}`}
                          </button>
                        </td>
                      </tr>
                      {expanded && (
                        <tr className="inv-sub" id={subId}>
                          <td colSpan={COLS.length}>
                            <table>
                              <caption className="sr-only">Stock by location for {r.productTitle}</caption>
                              <thead>
                                <tr>
                                  <th>Location</th>
                                  <th className="num">On hand</th>
                                  <th className="num">Available</th>
                                  <th className="num">Committed</th>
                                  <th className="num">Unavailable</th>
                                </tr>
                              </thead>
                              <tbody>
                                {r.levels.map((l) => (
                                  <tr key={l.locationId}>
                                    <td>{l.locationName}</td>
                                    <td className="num tabular">{qty(l.onHand)}</td>
                                    <td className="num tabular">{qty(l.available)}</td>
                                    <td className="num tabular">{qty(l.committed)}</td>
                                    <td className="num tabular">{qty(l.unavailable)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="inv-more">
            {list.hasNextPage ? (
              <button
                type="button"
                className="btn"
                disabled={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {list.isFetchingNextPage ? 'Loading…' : 'Load more'}
              </button>
            ) : (
              <span className="muted">
                Showing all {qty(items.length)} variant{items.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </>
      )}

      {importing && (
        <ImportDialog
          locations={locations}
          onClose={() => setImporting(false)}
          onDone={(message) => {
            setImporting(false);
            setFlash(message);
          }}
        />
      )}
    </>
  );
}

function Stat({
  label,
  value,
  tone,
  pressed,
  onClick,
  to,
}: {
  label: string;
  value: string | null;
  tone?: 'low' | 'out';
  pressed?: boolean;
  onClick?: () => void;
  to?: string;
}) {
  const body = (
    <>
      <span className="inv-stat-label">{label}</span>
      <span className={`inv-stat-value tabular ${tone === 'out' ? 'stock-out' : tone === 'low' ? 'stock-low' : ''}`}>
        {value ?? <span className="skel skel-line" style={{ width: 54, height: 20 }} />}
      </span>
    </>
  );
  if (to) {
    return (
      <Link className="inv-stat inv-stat-action" to={to}>
        {body}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button
        type="button"
        className={`inv-stat inv-stat-action${pressed ? ' on' : ''}`}
        aria-pressed={pressed}
        onClick={onClick}
      >
        {body}
      </button>
    );
  }
  return <div className="inv-stat">{body}</div>;
}

function NextExpiry({ date, tracked, warnDays }: { date: string | null; tracked: boolean; warnDays: number }) {
  if (!date) return <span className="muted">{tracked ? 'None' : '—'}</span>;
  const days = daysUntil(date);
  const cls = days < 0 ? 'stock-out' : days <= warnDays ? 'stock-low' : '';
  return (
    <span className={cls} title={days < 0 ? 'Past expiry' : `${days} day${days === 1 ? '' : 's'} left`}>
      {fmtDate(date)}
    </span>
  );
}
