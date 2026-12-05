import { useId, useState } from 'react';
import {
  inventoryErrorMessage,
  useLocations,
  useTransferStock,
  type InventoryDetail,
} from '../../lib/inventory-api';
import Dialog from './Dialog';
import { expiryIn, fmtDate, parseWhole, qty } from './format';

/**
 * Move available units to another active location (POST /v1/admin/inventory/transfer). Every
 * role may transfer. For a batch-tracked variant the lot moves with its dates, so a lot is picked.
 */
export default function TransferDialog({
  detail,
  presetFromId,
  presetBatchId,
  onClose,
  onDone,
}: {
  detail: InventoryDetail;
  presetFromId?: string;
  presetBatchId?: string;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const id = useId();
  const transfer = useTransferStock();
  const { data: locations, isLoading: locLoading } = useLocations();
  const tracked = detail.variant.trackBatches;

  const sources = detail.levels.filter((l) => l.available > 0);
  const [fromId, setFromId] = useState(presetFromId ?? sources[0]?.locationId ?? '');
  const [toId, setToId] = useState('');
  const [batchId, setBatchId] = useState(presetBatchId ?? '');
  const [quantity, setQuantity] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');

  const from = detail.levels.find((l) => l.locationId === fromId) ?? null;
  const destinations = (locations ?? []).filter((l) => l.isActive && l.id !== fromId);
  const lots = detail.batches.filter((b) => b.locationId === fromId && b.quantity > 0 && b.state !== 'expired');
  const lot = lots.find((b) => b.id === batchId) ?? null;
  const max = Math.min(from?.available ?? 0, tracked && lot ? lot.quantity : Infinity);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!fromId) return setErr('Choose the location to move units from.');
    if (!toId) return setErr('Choose the destination location.');
    if (toId === fromId) return setErr('Choose a destination that is different from the source location.');
    if (tracked && !lot) return setErr('This variant is batch-tracked. Choose the batch to move.');
    const n = parseWhole(quantity, 1);
    if (n === null) return setErr('Enter a whole number, 1 or more.');
    if (n > max) return setErr(`Only ${qty(max)} available unit${max === 1 ? '' : 's'} can move from here.`);
    const toName = destinations.find((l) => l.id === toId)?.name ?? 'the destination';
    transfer.mutate(
      {
        variantId: detail.variant.variantId,
        fromLocationId: fromId,
        toLocationId: toId,
        quantity: n,
        batchId: tracked ? lot?.id : undefined,
        note: note.trim() || undefined,
      },
      {
        onSuccess: (res) =>
          onDone(
            `Moved ${qty(n)} unit${n === 1 ? '' : 's'} to ${res.to.locationName || toName}. ${res.from.locationName || from?.locationName}: ${qty(res.from.available)} available; ${res.to.locationName || toName}: ${qty(res.to.available)} available.`,
          ),
        onError: (e2) => setErr(inventoryErrorMessage(e2)),
      },
    );
  }

  const busy = transfer.isPending;

  return (
    <Dialog title="Transfer stock" onClose={onClose} busy={busy}>
      <form onSubmit={submit} noValidate>
        <p className="muted inv-dialog-help">
          Moves available units between locations. Committed and unavailable units stay where they are.
        </p>
        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}
        {sources.length === 0 ? (
          <p className="muted">No location has available units of this variant to move.</p>
        ) : (
          <>
            <div className="row">
              <div className="field">
                <label htmlFor={`${id}-from`}>From</label>
                <select
                  id={`${id}-from`}
                  value={fromId}
                  onChange={(e) => {
                    setFromId(e.target.value);
                    setBatchId('');
                    if (e.target.value === toId) setToId('');
                  }}
                >
                  {sources.map((l) => (
                    <option key={l.locationId} value={l.locationId}>
                      {l.locationName} — {qty(l.available)} available
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor={`${id}-to`}>To</label>
                <select id={`${id}-to`} value={toId} onChange={(e) => setToId(e.target.value)} required>
                  <option value="" disabled>
                    {locLoading
                      ? 'Loading locations…'
                      : destinations.length
                        ? 'Choose a location'
                        : 'No other active location'}
                  </option>
                  {destinations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {tracked && (
              <div className="field">
                <label htmlFor={`${id}-lot`}>Batch</label>
                <select id={`${id}-lot`} value={lot?.id ?? ''} onChange={(e) => setBatchId(e.target.value)} required>
                  <option value="" disabled>
                    {lots.length ? 'Choose a batch' : 'No unexpired batches with units here'}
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

            <div className="field">
              <label htmlFor={`${id}-qty`}>Units</label>
              <input
                id={`${id}-qty`}
                className="input"
                type="number"
                inputMode="numeric"
                min={1}
                max={Number.isFinite(max) ? max : undefined}
                step={1}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                aria-describedby={`${id}-qty-hint`}
                required
              />
              <span id={`${id}-qty-hint`} className="muted inv-hint">
                Up to {qty(Number.isFinite(max) ? max : 0)}
              </span>
            </div>

            <div className="field">
              <label htmlFor={`${id}-note`}>Note (optional)</label>
              <textarea id={`${id}-note`} rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </>
        )}

        <div className="inv-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          {sources.length > 0 && (
            <button className="btn btn-primary" disabled={busy || destinations.length === 0}>
              {busy ? 'Moving…' : 'Transfer'}
            </button>
          )}
        </div>
      </form>
    </Dialog>
  );
}
