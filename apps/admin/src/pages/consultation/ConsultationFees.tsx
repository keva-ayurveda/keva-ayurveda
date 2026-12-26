import { useEffect, useState } from 'react';
import { Stethoscope } from 'lucide-react';
import { checkRupees, paiseFromRupees } from '@store/core';
import { BlockSkeleton } from '../../components/Skeleton';
import { useConsultationFees, useSaveConsultationFees } from '../../lib/consultation-api';
import { fieldAttrs, flag } from '../../lib/field-attrs';

/** The API's limits (apps/api/src/lib/consultation.ts): Razorpay's ₹1 minimum, and ₹1,00,000 at most. */
const MIN_CLINIC_FEE_PAISE = 1;
const MIN_ONLINE_FEE_PAISE = 100;
const MAX_FEE_PAISE = 10_000_000;

/** Paise as the rupees the field shows: exact, a whole-rupee amount without ".00". */
const toRupees = (paise: number | null | undefined) =>
  paise == null ? '' : (paise / 100).toFixed(2).replace(/\.00$/, '');

/**
 * Settings → Consultation fees. Typed in rupees, stored in paise. Everyone who can open Settings sees
 * the fees; only an owner or manager (settings.manage on the API) can change them.
 */
export function ConsultationFees({ canEdit }: { canEdit: boolean }) {
  const { data, isLoading, error } = useConsultationFees();
  const save = useSaveConsultationFees();
  const [clinic, setClinic] = useState('');
  const [online, setOnline] = useState('');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  useEffect(() => {
    if (data) {
      setClinic(toRupees(data.clinicFee));
      setOnline(toRupees(data.onlineFee));
    }
  }, [data]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr('');
    setOk('');
    const form = e.currentTarget;
    // The form is `noValidate`: the shared money rule and the limits are flagged on each field, then
    // checkValidity reports every broken control and lib/inline-validation shows its message.
    const clinicFee = paiseFromRupees(clinic);
    const onlineFee = paiseFromRupees(online);
    flag(form, 'clinic', checkRupees(clinic, { required: true, minPaise: MIN_CLINIC_FEE_PAISE, maxPaise: MAX_FEE_PAISE }));
    let onlineProblem = checkRupees(online, { required: true, maxPaise: MAX_FEE_PAISE });
    if (!onlineProblem && onlineFee !== null && onlineFee < MIN_ONLINE_FEE_PAISE) {
      onlineProblem = 'The online fee must be at least ₹1: Razorpay does not take smaller payments.';
    }
    if (!onlineProblem && onlineFee !== null && clinicFee !== null && onlineFee > clinicFee) {
      onlineProblem = 'The online fee cannot be more than the clinic fee.';
    }
    flag(form, 'online', onlineProblem);
    if (!form.checkValidity() || clinicFee === null || onlineFee === null) {
      form.querySelector<HTMLElement>('input:invalid, select:invalid, textarea:invalid')?.focus();
      return;
    }
    try {
      await save.mutateAsync({ clinicFee, onlineFee });
      setOk('Saved');
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Could not save. Try again.');
    }
  }

  return (
    <div className="card" style={{ padding: 24, marginBottom: 16 }}>
      <h3 className="sec-title" style={{ marginTop: 0 }}>
        <Stethoscope className="sec-ico" size={18} aria-hidden="true" />
        Consultation fees
      </h3>
      <p className="field-hint" style={{ marginTop: -4, marginBottom: 12 }}>
        The online fee is what a patient pays when booking on the website. It cannot be more than the clinic fee.
      </p>
      {data && !data.paymentsEnabled && (
        <p className="muted">Online payment is switched off, so the website does not show these fees yet.</p>
      )}
      {error && (
        <div className="err" role="alert">
          {String(error)}
        </div>
      )}
      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}
      {ok && <div className="ok">{ok}</div>}
      {isLoading ? (
        <BlockSkeleton />
      ) : (
        <form onSubmit={submit} noValidate>
          <div className="row">
            <div className="field">
              <label htmlFor="consult-clinic-fee">Clinic fee ₹</label>
              <input
                id="consult-clinic-fee"
                name="clinic"
                className="input"
                {...fieldAttrs.rupees}
                required
                value={clinic}
                disabled={!canEdit}
                onChange={(e) => {
                  // The online fee is checked against this one, so its flag lapses as well.
                  e.currentTarget.setCustomValidity('');
                  if (e.currentTarget.form) flag(e.currentTarget.form, 'online', null);
                  setClinic(e.target.value);
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="consult-online-fee">Online fee ₹</label>
              <input
                id="consult-online-fee"
                name="online"
                className="input"
                {...fieldAttrs.rupees}
                required
                value={online}
                disabled={!canEdit}
                onChange={(e) => {
                  e.currentTarget.setCustomValidity('');
                  setOnline(e.target.value);
                }}
              />
            </div>
          </div>
          {canEdit && (
            <button type="submit" className="btn" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : 'Save fees'}
            </button>
          )}
        </form>
      )}
      {!canEdit && <p className="muted" style={{ marginBottom: 0 }}>Only an owner or manager can change these.</p>}
    </div>
  );
}
