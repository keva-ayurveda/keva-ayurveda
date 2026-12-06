import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  BATCH_NUMBER_MAX,
  inventoryErrorMessage,
  NOTE_MAX,
  parseApiError,
  RECEIVE_MAX_LINES,
  SUPPLIER_MAX,
  useInventoryDetail,
  useInventorySettings,
  useLocations,
  useReceiveStock,
  type ReceiveLine,
} from '../lib/inventory-api';
import VariantPicker from '../components/inventory/VariantPicker';
import { TrackedTag } from '../components/inventory/badges';
import {
  daysUntil,
  inr,
  isIsoDate,
  paiseToRupeesInput,
  parseWhole,
  qty,
  rupeesToPaise,
  todayIst,
  variantName,
} from '../components/inventory/format';
import './inventory.css';

type LineVariant = {
  variantId: string;
  productTitle: string;
  variantTitle: string | null;
  sku: string | null;
  trackBatches: boolean;
  costAmount: number | null;
};

type Line = {
  key: string;
  variant: LineVariant;
  quantity: string;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  unitCost: string;
};

let nextKey = 0;
const newLine = (variant: LineVariant): Line => ({
  key: `l${++nextKey}`,
  variant,
  quantity: '',
  batchNumber: '',
  mfgDate: '',
  expiryDate: '',
  unitCost: paiseToRupeesInput(variant.costAmount),
});

/** Goods in from a supplier: location, invoice details and one line per variant (and lot). */
export default function ReceiveStock() {
  const id = useId();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const presetVariantId = params.get('variantId') ?? undefined;

  const { data: locations, isLoading: locLoading } = useLocations();
  const { data: settings } = useInventorySettings();
  const { data: preset } = useInventoryDetail(presetVariantId);
  const receive = useReceiveStock();

  const active = useMemo(() => (locations ?? []).filter((l) => l.isActive), [locations]);
  const [locationId, setLocationId] = useState('');
  useEffect(() => {
    if (!locationId && active.length) setLocationId(active.find((l) => l.isDefault)?.id ?? active[0]!.id);
  }, [active, locationId]);

  const [supplier, setSupplier] = useState('');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [err, setErr] = useState('');
  const [lineErrors, setLineErrors] = useState<Record<string, string[]>>({});
  const [hint, setHint] = useState('');
  const qtyRefs = useRef(new Map<string, HTMLInputElement>());
  const focusKey = useRef<string | null>(null);

  // Opened from a variant's page: start with that variant on the first line.
  const seeded = useRef(false);
  useEffect(() => {
    if (!preset || seeded.current) return;
    seeded.current = true;
    const v = preset.variant;
    const line = newLine({
      variantId: v.variantId,
      productTitle: v.productTitle,
      variantTitle: v.variantTitle,
      sku: v.sku,
      trackBatches: v.trackBatches,
      costAmount: v.costAmount,
    });
    focusKey.current = line.key;
    setLines((ls) => (ls.length ? ls : [line]));
  }, [preset]);

  useEffect(() => {
    if (!focusKey.current) return;
    qtyRefs.current.get(focusKey.current)?.focus();
    focusKey.current = null;
  });

  const requireExpiry = settings?.requireExpiryForBatches ?? true;
  const minShelf = settings?.minShelfLifeDays ?? 0;
  const today = todayIst();

  function addVariant(v: LineVariant) {
    setHint('');
    const existing = lines.find((l) => l.variant.variantId === v.variantId);
    // A batch-tracked variant can arrive in several lots, one line each; otherwise one line is enough.
    if (existing && !v.trackBatches) {
      setHint(`${variantName(v.productTitle, v.variantTitle)} is already on the list.`);
      focusKey.current = existing.key;
      return;
    }
    if (lines.length >= RECEIVE_MAX_LINES) {
      setHint(`A receipt can hold at most ${RECEIVE_MAX_LINES} lines. Save this one and start another.`);
      return;
    }
    const line = newLine(v);
    focusKey.current = line.key;
    setLines((ls) => [...ls, line]);
  }

  function patch(key: string, change: Partial<Line>) {
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...change } : l)));
    setLineErrors((e) => {
      if (!e[key]) return e;
      const next = { ...e };
      delete next[key];
      return next;
    });
  }

  function remove(key: string) {
    setLines((ls) => ls.filter((l) => l.key !== key));
    setLineErrors((e) => {
      const next = { ...e };
      delete next[key];
      return next;
    });
  }

  /** Mirrors the API's refusals (batch_required, expiry_required, batch_expired) before sending. */
  function validate(): { payload: ReceiveLine[]; errors: Record<string, string[]> } {
    const errors: Record<string, string[]> = {};
    const payload: ReceiveLine[] = [];
    for (const l of lines) {
      const problems: string[] = [];
      const n = parseWhole(l.quantity, 1);
      if (n === null) problems.push('Enter the units received: a whole number, 1 or more.');
      const out: ReceiveLine = { variantId: l.variant.variantId, quantity: n ?? 0 };
      if (l.variant.trackBatches) {
        const batch = l.batchNumber.trim();
        if (!batch) problems.push('Enter the batch number. This variant is batch-tracked.');
        else out.batchNumber = batch;
        if (l.mfgDate && !isIsoDate(l.mfgDate)) problems.push('The manufacture date is not a valid date.');
        if (l.expiryDate && !isIsoDate(l.expiryDate)) problems.push('The expiry date is not a valid date.');
        if (!l.expiryDate && requireExpiry) problems.push('Enter the expiry date.');
        if (l.expiryDate && l.expiryDate < today) problems.push('This batch has already expired, so it cannot be received.');
        if (l.mfgDate && l.mfgDate > today) problems.push('The manufacture date cannot be in the future.');
        if (l.mfgDate && l.expiryDate && l.mfgDate > l.expiryDate)
          problems.push('The manufacture date must be on or before the expiry date.');
        if (l.mfgDate) out.mfgDate = l.mfgDate;
        if (l.expiryDate) out.expiryDate = l.expiryDate;
      }
      const cost = rupeesToPaise(l.unitCost);
      if (cost !== null && Number.isNaN(cost)) problems.push('Enter the unit cost in rupees, like 120 or 120.50.');
      else if (cost !== null) out.unitCostAmount = cost;
      if (problems.length) errors[l.key] = problems;
      payload.push(out);
    }
    return { payload, errors };
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setHint('');
    if (!locationId) return setErr('Choose the location receiving the goods.');
    if (lines.length === 0) return setErr('Add at least one line.');
    const { payload, errors } = validate();
    setLineErrors(errors);
    const bad = Object.keys(errors).length;
    if (bad) return setErr(`Fix ${bad} line${bad === 1 ? '' : 's'} marked below.`);

    receive.mutate(
      {
        locationId,
        supplier: supplier.trim() || undefined,
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
        lines: payload,
      },
      {
        onSuccess: (res) => {
          const where = active.find((l) => l.id === locationId)?.name ?? 'the location';
          const flash = `Received ${qty(res.units)} unit${res.units === 1 ? '' : 's'} on ${qty(res.lines)} line${
            res.lines === 1 ? '' : 's'
          } at ${where}${reference.trim() ? `, invoice ${reference.trim()}` : ''}.`;
          const single = lines.every((l) => l.variant.variantId === lines[0]?.variant.variantId);
          nav(single && lines[0] ? `/inventory/${lines[0].variant.variantId}` : '/inventory', { state: { flash } });
        },
        onError: (e2) => {
          const message = inventoryErrorMessage(e2);
          // Point at the line the API refused: `line` is its 0-based index in the lines sent, which
          // are these lines in order. (A variant can be on several lines, one per lot, so the
          // variant id alone cannot say which.) Location refusals carry no line.
          const { body } = parseApiError(e2);
          const idx = typeof body?.line === 'number' ? body.line : null;
          const target = idx !== null ? lines[idx] : undefined;
          if (target) setLineErrors({ [target.key]: [message] });
          setErr(target ? `${message} See the line marked below.` : message);
        },
      },
    );
  }

  const busy = receive.isPending;
  const units = lines.reduce((n, l) => n + (parseWhole(l.quantity, 1) ?? 0), 0);
  const value = lines.reduce((sum, l) => {
    const c = rupeesToPaise(l.unitCost);
    const n = parseWhole(l.quantity, 1);
    return c !== null && !Number.isNaN(c) && n ? sum + c * n : sum;
  }, 0);
  const anyTracked = lines.some((l) => l.variant.trackBatches);

  return (
    <>
      <div className="topbar">
        <h1>Receive stock</h1>
        <div className="topbar-actions">
          <Link className="btn btn-ghost" to={presetVariantId ? `/inventory/${presetVariantId}` : '/inventory'}>
            Cancel
          </Link>
          <button className="btn btn-primary" form={`${id}-form`} disabled={busy || lines.length === 0}>
            {busy ? 'Receiving…' : `Receive${units ? ` ${qty(units)} unit${units === 1 ? '' : 's'}` : ''}`}
          </button>
        </div>
      </div>

      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}

      <form id={`${id}-form`} onSubmit={submit} noValidate>
        <div className="card inv-section inv-pad-lg">
          <div className="row">
            <div className="field">
              <label htmlFor={`${id}-loc`}>Location</label>
              <select
                id={`${id}-loc`}
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                required
              >
                {locLoading && <option value="">Loading…</option>}
                {!locLoading && active.length === 0 && <option value="">No active location</option>}
                {active.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                    {l.isDefault ? ' (default)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor={`${id}-sup`}>Supplier (optional)</label>
              <input
                id={`${id}-sup`}
                className="input"
                value={supplier}
                maxLength={SUPPLIER_MAX}
                onChange={(e) => setSupplier(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor={`${id}-ref`}>Supplier invoice no. (optional)</label>
              <input
                id={`${id}-ref`}
                className="input"
                value={reference}
                maxLength={100}
                onChange={(e) => setReference(e.target.value)}
              />
            </div>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor={`${id}-note`}>Note (optional)</label>
            <textarea id={`${id}-note`} rows={2} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        <section className="card inv-section inv-overflow" aria-labelledby={`${id}-lines-h`}>
          <div className="inv-section-head">
            <h3 id={`${id}-lines-h`}>Lines</h3>
            <span className="muted inv-hint">
              {lines.length
                ? `${qty(lines.length)} line${lines.length === 1 ? '' : 's'} · ${qty(units)} units${value ? ` · ${inr(value)} at cost` : ''}`
                : `Up to ${RECEIVE_MAX_LINES} lines`}
            </span>
          </div>
          <div className="inv-pad">
            <VariantPicker
              onPick={(r) =>
                addVariant({
                  variantId: r.variantId,
                  productTitle: r.productTitle,
                  variantTitle: r.variantTitle,
                  sku: r.sku,
                  trackBatches: r.trackBatches,
                  costAmount: r.costAmount,
                })
              }
            />
            {hint && (
              <p className="muted inv-hint" role="status">
                {hint}
              </p>
            )}
          </div>

          {lines.length === 0 ? (
            <p className="muted inv-pad">Search above to add the first line.</p>
          ) : (
            <div className="inv-scroll">
              <table className="inv-table inv-lines">
                <thead>
                  <tr>
                    <th>Variant</th>
                    <th>Units</th>
                    {anyTracked && <th>Batch number</th>}
                    {anyTracked && <th>Manufactured</th>}
                    {anyTracked && <th>Expires{requireExpiry ? '' : ' (optional)'}</th>}
                    <th>Unit cost ₹</th>
                    <th>
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l, i) => {
                    const name = variantName(l.variant.productTitle, l.variant.variantTitle);
                    const problems = lineErrors[l.key];
                    const errId = `${id}-${l.key}-err`;
                    const shelfDays = l.expiryDate && isIsoDate(l.expiryDate) ? daysUntil(l.expiryDate) : null;
                    const insideShelf = shelfDays !== null && shelfDays >= 0 && minShelf > 0 && shelfDays < minShelf;
                    const described = problems ? errId : undefined;
                    return (
                      <tr key={l.key} className={problems ? 'inv-line-bad' : undefined}>
                        <td>
                          <b>{name}</b>
                          <div className="muted">
                            {l.variant.sku ? `SKU ${l.variant.sku}` : 'No SKU'}
                            {l.variant.trackBatches && <TrackedTag />}
                          </div>
                          {problems && (
                            <ul className="inv-line-errs" id={errId}>
                              {problems.map((p) => (
                                <li key={p}>{p}</li>
                              ))}
                            </ul>
                          )}
                          {insideShelf && !problems && (
                            <div className="stock-low inv-hint">
                              Expires in {shelfDays} day{shelfDays === 1 ? '' : 's'}: inside the {minShelf}-day minimum shelf
                              life, so it will not be sold.
                            </div>
                          )}
                        </td>
                        <td>
                          <input
                            ref={(el) => {
                              if (el) qtyRefs.current.set(l.key, el);
                              else qtyRefs.current.delete(l.key);
                            }}
                            className="input inv-in-qty"
                            type="number"
                            inputMode="numeric"
                            min={1}
                            step={1}
                            aria-label={`Units of ${name}, line ${i + 1}`}
                            aria-describedby={described}
                            aria-invalid={!!problems}
                            value={l.quantity}
                            onChange={(e) => patch(l.key, { quantity: e.target.value })}
                          />
                        </td>
                        {anyTracked &&
                          (l.variant.trackBatches ? (
                            <>
                              <td>
                                <input
                                  className="input inv-in-batch"
                                  aria-label={`Batch number for ${name}, line ${i + 1}`}
                                  aria-describedby={described}
                                  maxLength={BATCH_NUMBER_MAX}
                                  value={l.batchNumber}
                                  onChange={(e) => patch(l.key, { batchNumber: e.target.value })}
                                />
                              </td>
                              <td>
                                <input
                                  className="input inv-in-date"
                                  type="date"
                                  max={today}
                                  aria-label={`Manufacture date for ${name}, line ${i + 1}`}
                                  aria-describedby={described}
                                  value={l.mfgDate}
                                  onChange={(e) => patch(l.key, { mfgDate: e.target.value })}
                                />
                              </td>
                              <td>
                                <input
                                  className="input inv-in-date"
                                  type="date"
                                  min={today}
                                  aria-label={`Expiry date for ${name}, line ${i + 1}`}
                                  aria-describedby={described}
                                  value={l.expiryDate}
                                  onChange={(e) => patch(l.key, { expiryDate: e.target.value })}
                                />
                              </td>
                            </>
                          ) : (
                            <td colSpan={3} className="muted">
                              Not batch-tracked
                            </td>
                          ))}
                        <td>
                          <input
                            className="input inv-in-cost"
                            inputMode="decimal"
                            placeholder="Optional"
                            aria-label={`Unit cost in rupees for ${name}, line ${i + 1}`}
                            aria-describedby={described}
                            value={l.unitCost}
                            onChange={(e) => patch(l.key, { unitCost: e.target.value })}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label={`Remove line ${i + 1}, ${name}`}
                            onClick={() => remove(l.key)}
                            disabled={busy}
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </form>
    </>
  );
}
