import { useEffect, useId, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { checkIsoDate, checkRupees, checkText, checkWholeNumber } from '@store/core';
import { fieldAttrs, requiredText } from '../lib/field-attrs';
import {
  BATCH_NUMBER_MAX,
  inventoryErrorMessage,
  parseApiError,
  useInventoryDetail,
  useInventorySettings,
  useUpdateInventoryItem,
  useVariantMovements,
  type AdjustKind,
  type Batch,
  type InventoryDetail,
  type Movement,
  type UpdateInventoryItemInput,
} from '../lib/inventory-api';
import { DetailSkeleton } from '../components/Skeleton';
import { BatchStateBadge, ExpiryDays, TrackedTag, useCanManageStock } from '../components/inventory/badges';
import {
  fmtDate,
  fmtDateTime,
  inr,
  isIsoDate,
  MOVEMENT_LABELS,
  paiseToRupeesInput,
  parseWhole,
  qty,
  reasonLabel,
  rupeesToPaise,
  signed,
  todayIst,
  variantName,
} from '../components/inventory/format';
import AdjustDialog from '../components/inventory/AdjustDialog';
import TransferDialog from '../components/inventory/TransferDialog';
import BatchEditDialog from '../components/inventory/BatchEditDialog';
import RecallDialog from '../components/inventory/RecallDialog';
import './inventory.css';

type DialogState =
  | { type: 'adjust'; kind: AdjustKind; locationId?: string; batchId?: string }
  | { type: 'transfer'; fromId?: string; batchId?: string }
  | { type: 'batch'; batch: Batch }
  | { type: 'recall'; batch: Batch }
  | null;

const RECENT = 50;

/** One variant's stock: totals, levels per location, batches, movement history and actions. */
export default function InventoryItem() {
  const { variantId } = useParams();
  const canManage = useCanManageStock();
  const { data: detail, error } = useInventoryDetail(variantId);
  const [dialog, setDialog] = useState<DialogState>(null);
  const routerLocation = useLocation();
  const nav = useNavigate();
  // A one-time message handed over by Receive stock; cleared from history so a reload drops it.
  const [flash, setFlash] = useState<string>(
    () => (routerLocation.state as { flash?: string } | null)?.flash ?? '',
  );
  useEffect(() => {
    if ((routerLocation.state as { flash?: string } | null)?.flash) {
      nav(routerLocation.pathname, { replace: true, state: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const done = (message: string) => {
    setDialog(null);
    setFlash(message);
  };

  if (!detail) {
    return (
      <>
        <div className="topbar">
          <h1>Stock</h1>
          <Link className="btn btn-ghost btn-icon" to="/inventory" aria-label="Back to Inventory" title="Back to Inventory">
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
        </div>
        {error ? (
          <div className="err" role="alert">
            {[400, 404].includes(parseApiError(error).status ?? 0)
              ? 'No variant matches this address. It may have been deleted.'
              : inventoryErrorMessage(error)}
          </div>
        ) : (
          <DetailSkeleton />
        )}
      </>
    );
  }

  const v = detail.variant;
  const t = detail.totals;
  const threshold = v.effectiveLowStockThreshold;
  const isOut = t.available <= 0;
  const isLow = !isOut && t.available <= threshold;
  const hasStock = detail.levels.some((l) => l.available > 0);

  return (
    <>
      <div className="topbar">
        <div>
          <h1>{variantName(v.productTitle, v.variantTitle)}</h1>
          <div className="inv-subhead muted">
            {v.sku ? `SKU ${v.sku}` : 'No SKU'}
            {v.hsnCode && ` · HSN ${v.hsnCode}`}
            {` · Price ${inr(v.priceAmount)}`}
            {v.trackBatches && <TrackedTag />}
          </div>
        </div>
        <div className="topbar-actions">
          <Link className="btn btn-ghost btn-icon" to="/inventory" aria-label="Back to Inventory" title="Back to Inventory">
            <ArrowLeft size={16} aria-hidden="true" />
          </Link>
          <Link className="btn btn-ghost" to={`/products/${v.productId}`}>
            Product
          </Link>
          <Link className="btn btn-primary" to={`/inventory/receive?variantId=${v.variantId}`}>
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

      <div className="inv-stats">
        <div className="inv-stat">
          <span className="inv-stat-label">On hand</span>
          <span className="inv-stat-value tabular">{qty(t.onHand)}</span>
        </div>
        <div className="inv-stat">
          <span className="inv-stat-label">Available</span>
          <span className={`inv-stat-value tabular ${isOut ? 'stock-out' : isLow ? 'stock-low' : ''}`}>
            {qty(t.available)}
          </span>
        </div>
        <div className="inv-stat">
          <span className="inv-stat-label">Committed</span>
          <span className="inv-stat-value tabular">{qty(t.committed)}</span>
        </div>
        <div className="inv-stat">
          <span className="inv-stat-label">Unavailable</span>
          <span className="inv-stat-value tabular">{qty(t.unavailable)}</span>
        </div>
        <div className="inv-stat">
          <span className="inv-stat-label">Low-stock threshold</span>
          <span className="inv-stat-value tabular">
            {qty(threshold)}
            {isOut ? (
              <span className="badge failed">Out</span>
            ) : isLow ? (
              <span className="badge draft">Low</span>
            ) : null}
          </span>
        </div>
      </div>

      <div className="inv-detail-grid">
        <section className="card inv-section" aria-labelledby="inv-levels-h">
          <div className="inv-section-head">
            <h3 id="inv-levels-h">By location</h3>
            <div className="inv-section-actions">
              <button
                type="button"
                className="btn btn-sm"
                disabled={!hasStock}
                title={hasStock ? undefined : 'No available units to move'}
                onClick={() => setDialog({ type: 'transfer' })}
              >
                Transfer
              </button>
              {canManage && (
                <>
                  <button type="button" className="btn btn-sm" onClick={() => setDialog({ type: 'adjust', kind: 'adjust' })}>
                    Adjust
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setDialog({ type: 'adjust', kind: 'count' })}>
                    Count
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!hasStock}
                    onClick={() => setDialog({ type: 'adjust', kind: 'damage' })}
                  >
                    Mark damaged
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={t.unavailable <= 0}
                    title={t.unavailable > 0 ? undefined : 'No unavailable units to write off'}
                    onClick={() => setDialog({ type: 'adjust', kind: 'write_off' })}
                  >
                    Write off
                  </button>
                </>
              )}
            </div>
          </div>
          {detail.levels.length === 0 ? (
            <p className="muted inv-pad">No stock at any location yet. Receive stock to start.</p>
          ) : (
            <table className="inv-table">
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
                {detail.levels.map((l) => (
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
          )}
        </section>

        <SettingsPanel
          key={`${v.lowStockThreshold}|${v.costAmount}|${v.trackBatches}`}
          detail={detail}
          canManage={canManage}
          onDone={setFlash}
        />
      </div>

      {(v.trackBatches || detail.batches.length > 0) && (
        <section className="card inv-section" aria-labelledby="inv-batches-h">
          <div className="inv-section-head">
            <h3 id="inv-batches-h">Batches</h3>
            <span className="muted inv-hint">Lots with units first, then the 20 most recently emptied</span>
          </div>
          {detail.batches.length === 0 ? (
            <p className="muted inv-pad">No batches yet. Receiving stock creates them.</p>
          ) : (
            <div className="inv-scroll">
              <table className="inv-table">
                <thead>
                  <tr>
                    <th>Batch</th>
                    <th>Location</th>
                    <th>Manufactured</th>
                    <th>Expires</th>
                    <th>Time left</th>
                    <th className="num">Units</th>
                    <th>Supplier</th>
                    <th>Received</th>
                    <th>State</th>
                    <th>
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {detail.batches.map((b) => (
                    <tr key={b.id} className={b.quantity === 0 ? 'inv-empty-row' : undefined}>
                      <td>
                        <b>{b.batchNumber}</b>
                        {b.notes && <div className="muted">{b.notes}</div>}
                      </td>
                      <td>{b.locationName}</td>
                      <td>{fmtDate(b.mfgDate)}</td>
                      <td>{fmtDate(b.expiryDate)}</td>
                      <td>
                        <ExpiryDays days={b.daysToExpiry} state={b.state} />
                      </td>
                      <td className="num tabular">{qty(b.quantity)}</td>
                      <td>{b.supplier ?? <span className="muted">—</span>}</td>
                      <td>{fmtDateTime(b.receivedAt)}</td>
                      <td>
                        <BatchStateBadge state={b.state} />
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label={`Orders that received batch ${b.batchNumber}`}
                            onClick={() => setDialog({ type: 'recall', batch: b })}
                          >
                            Orders
                          </button>
                          {b.quantity > 0 && b.state !== 'expired' && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              aria-label={`Transfer units of batch ${b.batchNumber}`}
                              onClick={() => setDialog({ type: 'transfer', fromId: b.locationId, batchId: b.id })}
                            >
                              Transfer
                            </button>
                          )}
                          {canManage && b.state === 'expired' && b.quantity > 0 && (
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              aria-label={`Write off batch ${b.batchNumber}`}
                              onClick={() =>
                                setDialog({ type: 'adjust', kind: 'write_off', locationId: b.locationId, batchId: b.id })
                              }
                            >
                              Write off
                            </button>
                          )}
                          {canManage && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              aria-label={`Edit batch ${b.batchNumber}`}
                              onClick={() => setDialog({ type: 'batch', batch: b })}
                            >
                              Edit
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <MovementHistory variantId={v.variantId} recent={detail.recentMovements} />

      {dialog?.type === 'adjust' && (
        <AdjustDialog
          kind={dialog.kind}
          detail={detail}
          presetLocationId={dialog.locationId}
          presetBatchId={dialog.batchId}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
      {dialog?.type === 'transfer' && (
        <TransferDialog
          detail={detail}
          presetFromId={dialog.fromId}
          presetBatchId={dialog.batchId}
          onClose={() => setDialog(null)}
          onDone={done}
        />
      )}
      {dialog?.type === 'batch' && (
        <BatchEditDialog batch={dialog.batch} onClose={() => setDialog(null)} onDone={done} />
      )}
      {dialog?.type === 'recall' && (
        <RecallDialog batchId={dialog.batch.id} label={dialog.batch.batchNumber} onClose={() => setDialog(null)} />
      )}
    </>
  );
}

/** What is wrong with each setting, shown under its field. */
type SettingsErrors = Partial<Record<'threshold' | 'cost' | 'openingBatch' | 'openingExpiry', string>>;

/**
 * Low-stock threshold, unit cost and batch tracking (PATCH /v1/admin/inventory/:variantId).
 * Owner and manager edit; staff see the values. Remounted (keyed) when the saved values change.
 */
function SettingsPanel({
  detail,
  canManage,
  onDone,
}: {
  detail: InventoryDetail;
  canManage: boolean;
  onDone: (message: string) => void;
}) {
  const id = useId();
  const v = detail.variant;
  const update = useUpdateInventoryItem(v.variantId);
  const { data: settings } = useInventorySettings();

  const [threshold, setThreshold] = useState(v.lowStockThreshold === null ? '' : String(v.lowStockThreshold));
  const [cost, setCost] = useState(paiseToRupeesInput(v.costAmount));
  const [track, setTrack] = useState(v.trackBatches);
  const [openingBatch, setOpeningBatch] = useState('');
  const [openingExpiry, setOpeningExpiry] = useState('');
  const [err, setErr] = useState('');
  const [errors, setErrors] = useState<SettingsErrors>({});
  const clearError = (field: keyof SettingsErrors) => setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));

  const lotsHoldStock = detail.batches.some((b) => b.quantity > 0);
  const turningOn = track && !v.trackBatches;
  const needsOpening = turningOn && detail.totals.onHand > 0;
  const storeDefault = settings?.lowStockThreshold;

  if (!canManage) {
    return (
      <section className="card inv-section" aria-labelledby={`${id}-h`}>
        <div className="inv-section-head">
          <h3 id={`${id}-h`}>Stock settings</h3>
        </div>
        <dl className="inv-dl inv-pad">
          <dt>Low-stock threshold</dt>
          <dd>
            {qty(v.effectiveLowStockThreshold)}
            {v.lowStockThreshold === null && <span className="muted"> (store default)</span>}
          </dd>
          <dt>Unit cost</dt>
          <dd>{inr(v.costAmount)}</dd>
          <dt>Batch tracking</dt>
          <dd>{v.trackBatches ? 'On' : 'Off'}</dd>
        </dl>
      </section>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const input: UpdateInventoryItemInput = {};
    const problems: SettingsErrors = {};
    const put = (field: keyof SettingsErrors, problem: string | null) => {
      if (problem) problems[field] = problem;
    };

    const t = threshold.trim();
    put('threshold', checkWholeNumber(t, { required: false, min: 0 }));
    const nextThreshold = t === '' ? null : parseWhole(t, 0);
    if (!problems.threshold && nextThreshold !== v.lowStockThreshold) input.lowStockThreshold = nextThreshold;

    put('cost', checkRupees(cost, { required: false }));
    const nextCost = rupeesToPaise(cost);
    if (!problems.cost && nextCost !== null && !Number.isNaN(nextCost) && nextCost !== v.costAmount) input.costAmount = nextCost;
    if (!problems.cost && nextCost === null && v.costAmount !== null) input.costAmount = null;

    if (track !== v.trackBatches) {
      input.trackBatches = track;
      if (needsOpening) {
        const number = openingBatch.trim();
        const numberProblem = checkText(openingBatch, { max: BATCH_NUMBER_MAX });
        put('openingBatch', numberProblem && !number ? 'Enter an opening batch number. The units already on hand become that batch.' : numberProblem);
        const expiryProblem = checkIsoDate(openingExpiry, { required: false, min: todayIst() });
        put('openingExpiry', expiryProblem && isIsoDate(openingExpiry) ? 'The opening batch cannot already be expired.' : expiryProblem);
        input.openingBatchNumber = number;
        if (openingExpiry) input.openingExpiryDate = openingExpiry;
      }
    }

    setErrors(problems);
    if (Object.keys(problems).length) return;
    if (Object.keys(input).length === 0) return setErr('Nothing has changed.');
    update.mutate(input, {
      onSuccess: () => onDone('Stock settings saved.'),
      onError: (e2) => setErr(inventoryErrorMessage(e2)),
    });
  }

  const busy = update.isPending;

  return (
    <section className="card inv-section" aria-labelledby={`${id}-h`}>
      <div className="inv-section-head">
        <h3 id={`${id}-h`}>Stock settings</h3>
      </div>
      <form className="inv-pad" onSubmit={submit} noValidate>
        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}
        <div className="field" data-error={errors.threshold || undefined}>
          <label htmlFor={`${id}-thr`}>Low-stock threshold</label>
          <input
            id={`${id}-thr`}
            className="input"
            {...fieldAttrs.wholeNumber}
            maxLength={7}
            placeholder={storeDefault !== undefined ? `Store default (${storeDefault})` : 'Store default'}
            value={threshold}
            aria-invalid={errors.threshold ? true : undefined}
            onChange={(e) => {
              setThreshold(e.target.value);
              clearError('threshold');
            }}
            aria-describedby={`${id}-thr-hint`}
          />
          <span id={`${id}-thr-hint`} className="muted inv-hint">
            Low when available is above 0 and at or below this. Leave blank for the store default.
          </span>
        </div>
        <div className="field" data-error={errors.cost || undefined}>
          <label htmlFor={`${id}-cost`}>Unit cost (₹)</label>
          <input
            id={`${id}-cost`}
            className="input"
            {...fieldAttrs.rupees}
            placeholder="Not set"
            value={cost}
            aria-invalid={errors.cost ? true : undefined}
            onChange={(e) => {
              setCost(e.target.value);
              clearError('cost');
            }}
            aria-describedby={`${id}-cost-hint`}
          />
          <span id={`${id}-cost-hint`} className="muted inv-hint">
            Used for stock value. Receiving with a unit cost may update it.
          </span>
        </div>
        <div className="field">
          <label className="dt-check inv-check">
            <input
              type="checkbox"
              checked={track}
              disabled={v.trackBatches && lotsHoldStock}
              onChange={(e) => setTrack(e.target.checked)}
              aria-describedby={`${id}-trk-hint`}
            />
            Track batches (lot number, manufacture and expiry dates)
          </label>
          <span id={`${id}-trk-hint`} className="muted inv-hint">
            {v.trackBatches && lotsHoldStock
              ? 'Cannot be turned off while any batch still holds units.'
              : 'Sold first-expiry, first-out. Every receipt then needs a batch number.'}
          </span>
        </div>
        {needsOpening && (
          <div className="inv-callout">
            <p>
              {qty(detail.totals.onHand)} unit{detail.totals.onHand === 1 ? ' is' : 's are'} already on hand. At each location they
              become one opening batch.
            </p>
            <div className="row">
              <div className="field" data-error={errors.openingBatch || undefined}>
                <label htmlFor={`${id}-ob`}>Opening batch number</label>
                <input
                  id={`${id}-ob`}
                  className="input"
                  {...requiredText}
                  value={openingBatch}
                  maxLength={BATCH_NUMBER_MAX}
                  aria-invalid={errors.openingBatch ? true : undefined}
                  onChange={(e) => {
                    setOpeningBatch(e.target.value);
                    clearError('openingBatch');
                  }}
                />
              </div>
              <div className="field" data-error={errors.openingExpiry || undefined}>
                <label htmlFor={`${id}-oe`}>Expiry (optional)</label>
                <input
                  id={`${id}-oe`}
                  className="input"
                  type="date"
                  min={todayIst()}
                  value={openingExpiry}
                  aria-invalid={errors.openingExpiry ? true : undefined}
                  onChange={(e) => {
                    setOpeningExpiry(e.target.value);
                    clearError('openingExpiry');
                  }}
                />
              </div>
            </div>
          </div>
        )}
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save settings'}
        </button>
      </form>
    </section>
  );
}

/**
 * The ledger for this variant, newest first. The detail response carries the latest 50; Load
 * more switches to the movements endpoint and follows its cursor.
 */
function MovementHistory({ variantId, recent }: { variantId: string; recent: Movement[] }) {
  const [more, setMore] = useState(false);
  const mv = useVariantMovements(variantId, more);
  const rows = more && mv.data ? mv.data.pages.flatMap((p) => p.items) : recent;
  const canLoadMore = more ? !!mv.hasNextPage : recent.length >= RECENT;
  const loading = more && (mv.isLoading || mv.isFetchingNextPage);

  return (
    <section className="card inv-section" aria-labelledby="inv-mv-h">
      <div className="inv-section-head">
        <h3 id="inv-mv-h">Movement history</h3>
        <span className="muted inv-hint">Every change to these figures, newest first</span>
      </div>
      {mv.error && (
        <div className="err inv-pad" role="alert">
          {inventoryErrorMessage(mv.error)}
        </div>
      )}
      {rows.length === 0 ? (
        <p className="muted inv-pad">No movements yet.</p>
      ) : (
        <div className="inv-scroll">
          <table className="inv-table">
            <thead>
              <tr>
                <th>Change</th>
                <th>When</th>
                <th>Location</th>
                <th className="num">On hand</th>
                <th className="num">Available</th>
                <th className="num">Committed</th>
                <th className="num">Unavailable</th>
                <th>Reference</th>
                <th>By</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td>
                    <b>{MOVEMENT_LABELS[m.kind] ?? m.kind.replace(/_/g, ' ')}</b>
                    {(m.reason || m.note) && (
                      <div className="muted inv-wrap">{[reasonLabel(m.reason), m.note].filter(Boolean).join(' · ')}</div>
                    )}
                  </td>
                  <td>{fmtDateTime(m.createdAt)}</td>
                  <td>
                    {m.locationName ?? <span className="muted">—</span>}
                    {m.batchNumber && <div className="muted">Batch {m.batchNumber}</div>}
                  </td>
                  <Delta n={m.deltaOnHand} />
                  <Delta n={m.deltaAvailable} />
                  <Delta n={m.deltaCommitted} />
                  <Delta n={m.deltaUnavailable} />
                  <td>
                    <Reference type={m.referenceType} id={m.referenceId} />
                  </td>
                  <td>{m.actorName ?? <span className="muted">{m.actorUserId ? 'Staff' : 'System'}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {(canLoadMore || loading) && (
        <div className="inv-more inv-pad">
          <button
            type="button"
            className="btn"
            disabled={loading}
            onClick={() => (more ? void mv.fetchNextPage() : setMore(true))}
          >
            {loading ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </section>
  );
}

function Delta({ n }: { n: number }) {
  return (
    <td className={`num tabular ${n > 0 ? 'inv-up' : n < 0 ? 'inv-down' : ''}`}>
      {n === 0 ? <span className="muted" aria-label="no change">·</span> : signed(n)}
    </td>
  );
}

function Reference({ type, id }: { type: string | null; id: string | null }) {
  if (!type) return <span className="muted">—</span>;
  if (type === 'order' && id) {
    return (
      <Link to={`/orders/${id}`} className="inv-title">
        Order
      </Link>
    );
  }
  const label = type.replace(/_/g, ' ');
  return <span>{label.charAt(0).toUpperCase() + label.slice(1)}</span>;
}
