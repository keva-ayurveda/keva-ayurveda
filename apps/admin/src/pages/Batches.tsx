import { useEffect, useId, useState } from 'react';
import { ArrowLeft, CalendarClock, CalendarX, Layers, type LucideIcon } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  inventoryErrorMessage,
  SEARCH_MAX,
  useBatches,
  useInventorySettings,
  useLocations,
  type BatchListItem,
  type BatchListParams,
} from '../lib/inventory-api';
import { TableCardSkeleton } from '../components/Skeleton';
import { BatchStateBadge, ExpiryDays } from '../components/inventory/badges';
import { fmtDate, qty, variantName } from '../components/inventory/format';
import RecallDialog from '../components/inventory/RecallDialog';
import './inventory.css';

type Tab = BatchListParams['state'];

const TABS: { label: string; value: Tab; icon: LucideIcon }[] = [
  { label: 'Expiring soon', value: 'expiring', icon: CalendarClock },
  { label: 'Expired', value: 'expired', icon: CalendarX },
  { label: 'All', value: 'all', icon: Layers },
];

const DAY_OPTIONS = [30, 60, 90, 180, 365];
/** The API's ceiling for `withinDays`. */
const MAX_DAYS = 3650;

const COLS = ['Batch', 'Product', 'Location', 'Expires', 'Time left', 'Units', 'State', ''];

function isTab(v: string | null): v is Tab {
  return v === 'expiring' || v === 'expired' || v === 'all';
}

/** Lots by expiry: what to sell or move first, what has expired, and which orders got a lot. */
export default function Batches() {
  const id = useId();
  const [params, setParams] = useSearchParams();
  const { data: settings } = useInventorySettings();
  const { data: locations = [] } = useLocations();

  // `state` matches the API's parameter; the dashboard links here with ?state=expiring|expired.
  const rawTab = params.get('state');
  const tab: Tab = isTab(rawTab) ? rawTab : 'expiring';
  const warnDays = settings?.expiryWarningDays ?? 90;
  const daysParam = Number(params.get('days'));
  const withinDays = Number.isInteger(daysParam) && daysParam > 0 && daysParam <= MAX_DAYS ? daysParam : warnDays;
  const locationId = params.get('location') ?? '';
  const q = params.get('q') ?? '';

  function setParam(key: string, value: string) {
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  }

  const [search, setSearch] = useState(q);
  useEffect(() => setSearch((s) => (s.trim() === q ? s : q)), [q]);
  useEffect(() => {
    if (search.trim() === q) return;
    const t = setTimeout(() => setParam('q', search.trim()), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const list = useBatches({ state: tab, withinDays: tab === 'expiring' ? withinDays : undefined, locationId, q });
  const items: BatchListItem[] = list.data?.pages.flatMap((p) => p.items) ?? [];
  const [recall, setRecall] = useState<BatchListItem | null>(null);

  const dayOptions = DAY_OPTIONS.includes(withinDays)
    ? DAY_OPTIONS
    : [...DAY_OPTIONS, withinDays].sort((a, b) => a - b);

  const emptyText =
    q || locationId
      ? 'No batches match these filters.'
      : tab === 'expiring'
        ? `No batch with units expires in the next ${withinDays} days.`
        : tab === 'expired'
          ? 'No expired batches.'
          : 'No batches yet. Receiving a batch-tracked variant creates them.';

  return (
    <>
      <div className="topbar">
        <h1>Batches</h1>
        <div className="topbar-actions">
          <Link className="btn btn-ghost btn-icon" to="/inventory" aria-label="Back to Inventory" title="Back to Inventory">
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
          <Link className="btn btn-primary" to="/inventory/receive">
            Receive stock
          </Link>
        </div>
      </div>

      <div className="inv-toolbar">
        <div className="filters" role="group" aria-label="Expiry state">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`btn ${tab === t.value ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={tab === t.value}
              onClick={() => setParam('state', t.value === 'expiring' ? '' : t.value)}
            >
              <t.icon size={14} aria-hidden="true" />
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'expiring' && (
          <>
            <label htmlFor={`${id}-days`} className="sr-only">
              Expiring within
            </label>
            <select
              id={`${id}-days`}
              className="inv-select"
              value={withinDays}
              onChange={(e) => setParam('days', Number(e.target.value) === warnDays ? '' : e.target.value)}
            >
              {dayOptions.map((d) => (
                <option key={d} value={d}>
                  Within {d} days{d === warnDays ? ' (store setting)' : ''}
                </option>
              ))}
            </select>
          </>
        )}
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
        <div className="inv-search">
          <label htmlFor={`${id}-q`} className="sr-only">
            Search by batch number, SKU or product
          </label>
          <input
            id={`${id}-q`}
            className="input"
            type="search"
            placeholder="Batch number, SKU or product"
            maxLength={SEARCH_MAX}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {list.error ? (
        <div className="err" role="alert">
          {inventoryErrorMessage(list.error)}
        </div>
      ) : list.isLoading ? (
        <TableCardSkeleton headers={COLS} rows={7} />
      ) : items.length === 0 ? (
        <div className="card inv-empty">
          <p>{emptyText}</p>
        </div>
      ) : (
        <>
          <div className="card">
            <table className="inv-table">
              <thead>
                <tr>
                  {COLS.map((c, i) => (
                    <th key={i} className={c === 'Units' ? 'num' : undefined}>
                      {c || <span className="sr-only">Actions</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <b>{b.batchNumber}</b>
                      <div className="muted">
                        {[b.mfgDate ? `Mfg ${fmtDate(b.mfgDate)}` : null, b.supplier].filter(Boolean).join(' · ') || ' '}
                      </div>
                    </td>
                    <td className="inv-cell-product">
                      <Link to={`/inventory/${b.variantId}`} className="inv-title">
                        {variantName(b.productTitle, b.variantTitle)}
                      </Link>
                      <div className="muted">{b.sku ? `SKU ${b.sku}` : 'No SKU'}</div>
                    </td>
                    <td>{b.locationName}</td>
                    <td>{fmtDate(b.expiryDate)}</td>
                    <td>
                      <ExpiryDays days={b.daysToExpiry} state={b.state} />
                    </td>
                    <td className="num tabular">{qty(b.quantity)}</td>
                    <td>
                      <BatchStateBadge state={b.state} />
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          aria-label={`Orders that received batch ${b.batchNumber}`}
                          onClick={() => setRecall(b)}
                        >
                          Orders
                        </button>
                        <Link
                          className="btn btn-ghost btn-sm"
                          to={`/inventory/${b.variantId}`}
                          aria-label={`Open stock for ${variantName(b.productTitle, b.variantTitle)}`}
                        >
                          Open
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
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
                Showing all {qty(items.length)} batch{items.length === 1 ? '' : 'es'}
              </span>
            )}
          </div>
        </>
      )}

      {recall && <RecallDialog batchId={recall.id} label={recall.batchNumber} onClose={() => setRecall(null)} />}
    </>
  );
}
