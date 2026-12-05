import { useId, useState } from 'react';
import {
  BATCH_NUMBER_MAX,
  inventoryErrorMessage,
  SUPPLIER_MAX,
  useInventorySettings,
  useUpdateBatch,
  type Batch,
  type UpdateBatchInput,
} from '../../lib/inventory-api';
import Dialog from './Dialog';
import { isIsoDate, todayIst } from './format';

/**
 * Fix a lot's number, dates or supplier (PATCH /v1/admin/inventory/batches/:id). Owner and
 * manager only. Sends only the fields that changed, so the audit row shows exactly the fix.
 */
export default function BatchEditDialog({
  batch,
  onClose,
  onDone,
}: {
  batch: Batch;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const id = useId();
  const update = useUpdateBatch();
  const { data: settings } = useInventorySettings();
  const [batchNumber, setBatchNumber] = useState(batch.batchNumber);
  const [mfgDate, setMfgDate] = useState(batch.mfgDate ?? '');
  const [expiryDate, setExpiryDate] = useState(batch.expiryDate ?? '');
  const [supplier, setSupplier] = useState(batch.supplier ?? '');
  const [err, setErr] = useState('');
  // The API refuses date changes once the expiry job has moved the lot (expiredAt set).
  const datesLocked = !!batch.expiredAt;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const number = batchNumber.trim();
    if (!number) return setErr('Enter the batch number.');
    if (mfgDate && !isIsoDate(mfgDate)) return setErr('Enter a valid manufacture date.');
    if (expiryDate && !isIsoDate(expiryDate)) return setErr('Enter a valid expiry date.');
    if (mfgDate && mfgDate > todayIst()) return setErr('The manufacture date cannot be in the future.');
    if (mfgDate && expiryDate && mfgDate > expiryDate) return setErr('The manufacture date must be on or before the expiry date.');
    if (!expiryDate && batch.expiryDate && (settings?.requireExpiryForBatches ?? true)) {
      return setErr('Batches need an expiry date in this store.');
    }

    const input: UpdateBatchInput = {};
    if (number !== batch.batchNumber) input.batchNumber = number;
    if ((mfgDate || null) !== batch.mfgDate) input.mfgDate = mfgDate || null;
    if ((expiryDate || null) !== batch.expiryDate) input.expiryDate = expiryDate || null;
    if ((supplier.trim() || null) !== batch.supplier) input.supplier = supplier.trim() || null;
    if (Object.keys(input).length === 0) return onClose();

    update.mutate(
      { id: batch.id, input },
      {
        onSuccess: () => onDone(`Batch ${number} updated.`),
        onError: (e2) => setErr(inventoryErrorMessage(e2)),
      },
    );
  }

  const busy = update.isPending;

  return (
    <Dialog title={`Edit batch ${batch.batchNumber}`} onClose={onClose} busy={busy}>
      <form onSubmit={submit} noValidate>
        <p className="muted inv-dialog-help">
          For fixing a typo or a wrong date. {batch.locationName} holds {batch.quantity} unit{batch.quantity === 1 ? '' : 's'} of
          this batch.
          {datesLocked && ' Its dates cannot change: the batch has already been expired.'}
        </p>
        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}
        <div className="field">
          <label htmlFor={`${id}-num`}>Batch number</label>
          <input
            id={`${id}-num`}
            className="input"
            value={batchNumber}
            maxLength={BATCH_NUMBER_MAX}
            onChange={(e) => setBatchNumber(e.target.value)}
            autoFocus
            required
          />
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor={`${id}-mfg`}>Manufactured</label>
            <input
              id={`${id}-mfg`}
              className="input"
              type="date"
              max={todayIst()}
              value={mfgDate}
              disabled={datesLocked}
              onChange={(e) => setMfgDate(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor={`${id}-exp`}>Expires</label>
            <input
              id={`${id}-exp`}
              className="input"
              type="date"
              min={mfgDate || undefined}
              value={expiryDate}
              disabled={datesLocked}
              onChange={(e) => setExpiryDate(e.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor={`${id}-sup`}>Supplier</label>
          <input
            id={`${id}-sup`}
            className="input"
            value={supplier}
            maxLength={SUPPLIER_MAX}
            onChange={(e) => setSupplier(e.target.value)}
          />
        </div>
        <div className="inv-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save batch'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
