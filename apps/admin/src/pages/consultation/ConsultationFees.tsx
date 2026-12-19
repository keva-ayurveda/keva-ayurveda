import { useEffect, useState } from 'react';
import { Stethoscope } from 'lucide-react';
import { BlockSkeleton } from '../../components/Skeleton';
import { useConsultationFees, useSaveConsultationFees } from '../../lib/consultation-api';

/** Rupees as typed ("400", "400.50") → whole paise, or null when not a positive amount with at most two decimals. */
function toPaise(text: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(text.trim())) return null;
  const paise = Math.round(Number(text) * 100);
  return paise > 0 ? paise : null;
}

/** The API's limits (apps/api/src/lib/consultation.ts): Razorpay's ₹1 minimum, and ₹1,00,000 at most. */
const MIN_ONLINE_FEE_PAISE = 100;
const MAX_FEE_PAISE = 10_000_000;

const toRupees =(paise: number | null | undefined) => (paise == null ? '' : String(paise / 100));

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

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setOk('');
    const clinicFee = toPaise(clinic);
    const onlineFee = toPaise(online);
    if (clinicFee === null || onlineFee === null) {
      setErr('Enter both fees in rupees, more than zero, with at most two decimals.');
      return;
    }
    if (onlineFee < MIN_ONLINE_FEE_PAISE) {
      setErr('The online fee must be at least ₹1: Razorpay does not take smaller payments.');
      return;
    }
    if (clinicFee > MAX_FEE_PAISE) {
      setErr('A fee cannot be more than ₹1,00,000.');
      return;
    }
    if (onlineFee > clinicFee) {
      setErr('The online fee cannot be more than the clinic fee.');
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
      {error && <div className="err">{String(error)}</div>}
      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}
      {ok && <div className="ok">{ok}</div>}
      {isLoading ? (
        <BlockSkeleton />
      ) : (
        <form onSubmit={submit}>
          <div className="row">
            <div className="field">
              <label htmlFor="consult-clinic-fee">Clinic fee ₹</label>
              <input
                id="consult-clinic-fee"
                className="input"
                inputMode="decimal"
                value={clinic}
                disabled={!canEdit}
                onChange={(e) => setClinic(e.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="consult-online-fee">Online fee ₹</label>
              <input
                id="consult-online-fee"
                className="input"
                inputMode="decimal"
                value={online}
                disabled={!canEdit}
                onChange={(e) => setOnline(e.target.value)}
                required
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
