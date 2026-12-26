import { useId, useMemo, useState } from 'react';
import { checkWholeNumber } from '@store/core';
import { fieldAttrs } from '../../lib/field-attrs';
import {
  inventoryErrorMessage,
  NOTE_MAX,
  useAdjustStock,
  useLocations,
  type AdjustKind,
  type AdjustReason,
  type InventoryDetail,
} from '../../lib/inventory-api';
import Dialog from './Dialog';
import { expiryIn, fmtDate, parseWhole, qty, REASON_LABELS } from './format';

/** What is wrong with a field, shown under it; the API's refusals stay in the banner. */
type Errors = Partial<Record<'location' | 'lot' | 'quantity' | 'note', string>>;

const TITLES: Record<AdjustKind, string> = {
  adjust: 'Adjust stock',
  count: 'Record a stock count',
  damage: 'Mark units damaged',
  write_off: 'Write off units',
};

const HELP: Record<AdjustKind, string> = {
  adjust: 'Corrects on hand and available by the amount you enter.',
  count: 'Sets on hand to the figure you counted. Available moves by the same difference.',
  damage: 'Moves sellable units to unavailable. They stay on hand until written off.',
  write_off: 'Removes unavailable (damaged or expired) units from stock for good.',
};

const REASONS: Record<AdjustKind, AdjustReason[]> = {
  adjust: ['correction', 'found', 'lost', 'theft', 'other'],
  count: ['cycle_count', 'correction', 'other'],
  damage: ['damaged', 'expired', 'recall', 'other'],
  write_off: ['damaged', 'expired', 'recall', 'other'],
};

const DONE: Record<AdjustKind, string> = {
  adjust: 'Stock adjusted.',
  count: 'Count saved.',
  damage: 'Units marked damaged.',
  write_off: 'Units written off.',
};

const SUBMIT: Record<AdjustKind, string> = {
  adjust: 'Save adjustment',
  count: 'Save count',
  damage: 'Mark damaged',
  write_off: 'Write off',
};

/**
 * Adjust, count, mark damaged and write off — one form, four contract kinds
 * (POST /v1/admin/inventory/adjust). Owner and manager only; the caller hides the trigger.
 */
export default function AdjustDialog({
  kind,
  detail,
  presetLocationId,
  presetBatchId,
  onClose,
  onDone,
}: {
  kind: AdjustKind;
  detail: InventoryDetail;
  presetLocationId?: string;
  presetBatchId?: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const id = useId();
  const adjust = useAdjustStock();
  const { data: locations } = useLocations();
  const tracked = detail.variant.trackBatches;

  // Every active location can take a count or a positive adjustment, even one with no stock yet.
  const locationOptions = useMemo(() => {
    const byId = new Map(detail.levels.map((l) => [l.locationId, l]));
    const active = (locations ?? []).filter((l) => l.isActive || byId.has(l.id));
    const list = active.length
      ? active.map((l) => ({ id: l.id, name: l.name, level: byId.get(l.id) ?? null }))
      : detail.levels.map((l) => ({ id: l.locationId, name: l.locationName, level: l }));
    return list;
  }, [detail.levels, locations]);

  const firstWithStock =
    detail.levels.find((l) => (kind === 'write_off' ? l.unavailable > 0 : l.onHand > 0))?.locationId ??
    detail.levels[0]?.locationId ??
    '';
  const [locationId, setLocationId] = useState(presetLocationId ?? firstWithStock);
  const [batchId, setBatchId] = useState(presetBatchId ?? '');
  const [direction, setDirection] = useState<'add' | 'remove'>(detail.totals.available > 0 ? 'remove' : 'add');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState<AdjustReason>(REASONS[kind][0]!);
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const clearError = (field: keyof Errors) => setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));

  const chosen = locationOptions.find((l) => l.id === locationId) ?? null;
  const level = chosen?.level ?? null;

  const needsStockInLot = kind === 'damage' || kind === 'write_off' || (kind === 'adjust' && direction === 'remove');
  const lots = detail.batches.filter(
    (b) => b.locationId === locationId && (!needsStockInLot || b.quantity > 0),
  );
  const lot = lots.find((b) => b.id === batchId) ?? null;

  const levelLimit =
    kind === 'write_off' ? (level?.unavailable ?? 0) : kind === 'count' ? Infinity : (level?.available ?? 0);
  const max =
    kind === 'count' || (kind === 'adjust' && direction === 'add')
      ? Infinity
      : Math.min(levelLimit, tracked && lot ? lot.quantity : Infinity);

  const current = tracked && lot ? lot.quantity : (level?.onHand ?? 0);
  const counted = kind === 'count' ? parseWhole(quantity, 0) : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const problems: Errors = {};
    if (!locationId) problems.location = 'Choose a location.';
    if (tracked && !lot) problems.lot = 'This variant is batch-tracked. Choose the batch.';
    const n = parseWhole(quantity, kind === 'count' ? 0 : 1);
    const quantityProblem = checkWholeNumber(quantity, { min: kind === 'count' ? 0 : 1 });
    if (quantityProblem) problems.quantity = quantityProblem;
    else if (n !== null && n > max) {
      const what = kind === 'write_off' ? 'unavailable' : 'available';
      problems.quantity = `Only ${qty(max)} ${what} unit${max === 1 ? '' : 's'} here${tracked && lot ? ' in this batch' : ''}.`;
    }
    if (reason === 'other' && !note.trim()) problems.note = 'Add a note saying why.';
    setErrors(problems);
    if (Object.keys(problems).length || n === null) return;
    if (
      kind === 'write_off' &&
      !confirm(`Write off ${qty(n)} unit${n === 1 ? '' : 's'} at ${chosen?.name ?? 'this location'}? This cannot be undone.`)
    ) {
      return;
    }
    const quantityToSend = kind === 'adjust' && direction === 'remove' ? -n : n;
    adjust.mutate(
      {
        variantId: detail.variant.variantId,
        locationId,
        batchId: tracked ? lot?.id : undefined,
        kind,
        quantity: quantityToSend,
        reason,
        note: note.trim() || undefined,
      },
      {
        onSuccess: (res) => {
          const where = res.level.locationName || chosen?.name || 'the location';
          onDone(
            `${DONE[kind]} ${where} now has ${qty(res.level.onHand)} on hand, ${qty(res.level.available)} available.`,
          );
        },
        onError: (e2) => setErr(inventoryErrorMessage(e2)),
      },
    );
  }

  const busy = adjust.isPending;

  return (
    <Dialog title={TITLES[kind]} onClose={onClose} busy={busy}>
      <form onSubmit={submit} noValidate>
        <p className="muted inv-dialog-help">{HELP[kind]}</p>
        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}
        <div className="field" data-error={errors.location}>
          <label htmlFor={`${id}-loc`}>Location</label>
          <select
            id={`${id}-loc`}
            value={locationId}
            aria-invalid={errors.location ? true : undefined}
            onChange={(e) => {
              setLocationId(e.target.value);
              setBatchId('');
              clearError('location');
              clearError('lot');
            }}
            required
          >
            <option value="" disabled>
              Choose a location
            </option>
            {locationOptions.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
                {l.level
                  ? ` — ${qty(l.level.onHand)} on hand, ${qty(l.level.available)} available${l.level.unavailable ? `, ${qty(l.level.unavailable)} unavailable` : ''}`
                  : ' — no stock yet'}
              </option>
            ))}
          </select>
        </div>

        {tracked && (
          <div className="field" data-error={errors.lot}>
            <label htmlFor={`${id}-lot`}>Batch</label>
            <select
              id={`${id}-lot`}
              value={lot?.id ?? ''}
              aria-invalid={errors.lot ? true : undefined}
              onChange={(e) => {
                setBatchId(e.target.value);
                clearError('lot');
              }}
              required
            >
              <option value="" disabled>
                {lots.length ? 'Choose a batch' : 'No batches at this location'}
              </option>
              {lots.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batchNumber} — {qty(b.quantity)} units
                  {b.expiryDate ? `, expires ${fmtDate(b.expiryDate)} (${expiryIn(b.daysToExpiry)})` : ''}
                </option>
              ))}
            </select>
          </div>
        )}

        {kind === 'adjust' && (
          <fieldset className="inv-radio-row">
            <legend className="sr-only">Direction</legend>
            <label className="dt-check">
              <input
                type="radio"
                name={`${id}-dir`}
                checked={direction === 'add'}
                onChange={() => setDirection('add')}
              />
              Add units
            </label>
            <label className="dt-check">
              <input
                type="radio"
                name={`${id}-dir`}
                checked={direction === 'remove'}
                onChange={() => setDirection('remove')}
              />
              Remove units
            </label>
          </fieldset>
        )}

        <div className="row">
          <div className="field" data-error={errors.quantity}>
            <label htmlFor={`${id}-qty`}>{kind === 'count' ? 'Counted on hand' : 'Units'}</label>
            <input
              id={`${id}-qty`}
              className="input"
              {...fieldAttrs.wholeNumber}
              maxLength={7}
              value={quantity}
              aria-invalid={errors.quantity ? true : undefined}
              onChange={(e) => {
                setQuantity(e.target.value);
                clearError('quantity');
              }}
              aria-describedby={`${id}-qty-hint`}
              autoFocus
              required
            />
            <span id={`${id}-qty-hint`} className="muted inv-hint">
              {kind === 'count'
                ? `Currently ${qty(current)} on hand${tracked && lot ? ' in this batch' : ''}${
                    counted !== null && counted !== current
                      ? `. Change: ${counted > current ? '+' : '−'}${qty(Math.abs(counted - current))}`
                      : ''
                  }`
                : Number.isFinite(max)
                  ? `Up to ${qty(max)}`
                  : ' '}
            </span>
          </div>
          <div className="field">
            <label htmlFor={`${id}-reason`}>Reason</label>
            <select id={`${id}-reason`} value={reason} onChange={(e) => setReason(e.target.value as AdjustReason)}>
              {REASONS[kind].map((r) => (
                <option key={r} value={r}>
                  {REASON_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field" data-error={errors.note}>
          <label htmlFor={`${id}-note`}>Note{reason === 'other' ? '' : ' (optional)'}</label>
          <textarea
            id={`${id}-note`}
            rows={2}
            maxLength={NOTE_MAX}
            required={reason === 'other'}
            value={note}
            aria-invalid={errors.note ? true : undefined}
            onChange={(e) => {
              setNote(e.target.value);
              clearError('note');
            }}
          />
        </div>

        <div className="inv-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className={`btn ${kind === 'write_off' ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>
            {busy ? 'Saving…' : SUBMIT[kind]}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
