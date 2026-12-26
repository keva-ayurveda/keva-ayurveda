import { useId, useState } from 'react';
import { checkIsoDate, checkText } from '@store/core';
import { fieldAttrs, requiredText } from '../../lib/field-attrs';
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
import { todayIst } from './format';

/** What is wrong with a field, shown under it; the API's refusals stay in the banner. */
type Errors = Partial<Record<'number' | 'mfg' | 'expiry', string>>;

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
  const [errors, setErrors] = useState<Errors>({});
  const clearError = (field: keyof Errors) => setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));
  // The API refuses date changes once the expiry job has moved the lot (expiredAt set).
  const datesLocked = !!batch.expiredAt;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const number = batchNumber.trim();
    const problems: Errors = {};
    const numberProblem = checkText(batchNumber, { max: BATCH_NUMBER_MAX });
    if (numberProblem) problems.number = number ? numberProblem : 'Enter the batch number.';
    // Made on or before today, and before it expires. An existing lot's expiry may be in the past: it really
    // has expired, and the typo being fixed may be on that very date.
    const mfgProblem = checkIsoDate(mfgDate, { required: false, max: todayIst() });
    if (mfgProblem) problems.mfg = mfgProblem;
    const expiryProblem = checkIsoDate(expiryDate, { required: false });
    if (expiryProblem) problems.expiry = expiryProblem;
    else if (!mfgProblem && mfgDate && expiryDate && mfgDate > expiryDate) {
      problems.mfg = 'The manufacture date must be on or before the expiry date.';
    } else if (!expiryDate && batch.expiryDate && (settings?.requireExpiryForBatches ?? true)) {
      problems.expiry = 'Batches need an expiry date in this store.';
    }
    setErrors(problems);
    if (Object.keys(problems).length) return;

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
        <div className="field" data-error={errors.number}>
          <label htmlFor={`${id}-num`}>Batch number</label>
          <input
            id={`${id}-num`}
            className="input"
            {...requiredText}
            value={batchNumber}
            maxLength={BATCH_NUMBER_MAX}
            aria-invalid={errors.number ? true : undefined}
            onChange={(e) => {
              setBatchNumber(e.target.value);
              clearError('number');
            }}
            autoFocus
          />
        </div>
        <div className="row">
          <div className="field" data-error={errors.mfg}>
            <label htmlFor={`${id}-mfg`}>Manufactured</label>
            <input
              id={`${id}-mfg`}
              className="input"
              type="date"
              max={todayIst()}
              value={mfgDate}
              disabled={datesLocked}
              aria-invalid={errors.mfg ? true : undefined}
              onChange={(e) => {
                setMfgDate(e.target.value);
                clearError('mfg');
              }}
            />
          </div>
          <div className="field" data-error={errors.expiry}>
            <label htmlFor={`${id}-exp`}>Expires</label>
            <input
              id={`${id}-exp`}
              className="input"
              type="date"
              min={mfgDate || undefined}
              value={expiryDate}
              disabled={datesLocked}
              aria-invalid={errors.expiry ? true : undefined}
              onChange={(e) => {
                setExpiryDate(e.target.value);
                clearError('expiry');
                clearError('mfg');
              }}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor={`${id}-sup`}>Supplier</label>
          <input
            id={`${id}-sup`}
            className="input"
            {...fieldAttrs.line}
            maxLength={SUPPLIER_MAX}
            value={supplier}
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
