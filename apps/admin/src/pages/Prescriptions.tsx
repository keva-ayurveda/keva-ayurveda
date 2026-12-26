import { useEffect, useState } from 'react';
import { CircleCheck, CircleX, FileClock, Inbox, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { checkIsoDate, checkWholeNumber } from '@store/core';
import { useAuth } from '../lib/auth';
import { fieldAttrs, requiredText } from '../lib/field-attrs';
import { TableCardSkeleton } from '../components/Skeleton';
import {
  istDatePlus,
  openPrescriptionFile,
  prescriptionErrorMessage,
  useApprovePrescription,
  usePrescriptions,
  usePrescriptionSettings,
  useRejectPrescription,
  useSavePrescriptionSettings,
  type AdminPrescription,
  type PrescriptionFilter,
  type PrescriptionMode,
  type PrescriptionStatus,
} from '../lib/prescriptions-api';

/**
 * Prescription review queue (COM-09, docs/store-operations.md §4). Owners and managers only:
 * prescriptions are health data. Each file opens through a 60-second link that the server audits.
 */

const TABS: { label: string; value: PrescriptionFilter; icon: LucideIcon }[] = [
  { label: 'To review', value: 'pending', icon: FileClock },
  { label: 'Approved', value: 'approved', icon: CircleCheck },
  { label: 'Rejected', value: 'rejected', icon: CircleX },
  { label: 'All', value: 'all', icon: Inbox },
];

const MODES: { value: PrescriptionMode; label: string; help: string }[] = [
  { value: 'off', label: 'Off', help: 'Prescription-only items sell like any other item.' },
  {
    value: 'upload',
    label: 'Upload at checkout',
    help: 'The customer uploads a prescription to place the order. The order is paid as normal and held from shipping until you approve it.',
  },
  {
    value: 'approved',
    label: 'Approve before ordering',
    help: 'Checkout needs a prescription you have already approved and that has not expired.',
  },
];

/** Reasons the customer sees. They say what to fix, never anything clinical. */
const REJECT_REASONS = [
  'The file is unreadable',
  'The prescription has expired',
  'It does not cover the item ordered',
  'Prescriber details are missing',
  'This is not a prescription',
];

const BADGE: Record<PrescriptionStatus, string> = { pending: 'draft', approved: 'active', rejected: 'failed' };
const STATUS_LABEL: Record<PrescriptionStatus, string> = {
  pending: 'To review',
  approved: 'Approved',
  rejected: 'Rejected',
};

const DATE_FMT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };
const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', DATE_FMT);
/** A YYYY-MM-DD date, shown as that calendar day whatever the browser's time zone. */
const calendarDay = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-IN', { ...DATE_FMT, timeZone: 'UTC' });
const fileKind = (mime: string) => (mime === 'application/pdf' ? 'PDF' : 'Image');
const fileSize = (bytes: number | null) =>
  bytes == null
    ? ''
    : bytes >= 1048576
      ? `${(bytes / 1048576).toFixed(1)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export default function Prescriptions() {
  const { role } = useAuth();
  const canReview = role === 'owner' || role === 'manager';
  const [tab, setTab] = useState<PrescriptionFilter>('pending');
  const [err, setErr] = useState('');
  const [approving, setApproving] = useState<AdminPrescription | null>(null);
  const [rejecting, setRejecting] = useState<AdminPrescription | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  const list = usePrescriptions(tab, canReview);
  const { data: settings } = usePrescriptionSettings(canReview);
  const pages = list.data?.pages ?? [];
  const items = pages.flatMap((p) => p.items);
  const counts = pages[0]?.counts;

  if (role && !canReview) {
    return (
      <>
        <div className="topbar">
          <h1>Prescriptions</h1>
        </div>
        <p className="muted">Only owners and managers can review prescriptions.</p>
      </>
    );
  }

  async function view(p: AdminPrescription) {
    setErr('');
    setOpening(p.id);
    try {
      await openPrescriptionFile(p.id);
    } catch (e) {
      setErr(prescriptionErrorMessage(e));
    } finally {
      setOpening(null);
    }
  }

  return (
    <>
      <div className="topbar">
        <h1>Prescriptions</h1>
        <div className="filters" role="group" aria-label="Filter prescriptions">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`btn ${tab === t.value ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={tab === t.value}
              onClick={() => setTab(t.value)}
            >
              <t.icon size={14} aria-hidden="true" />
              {t.label}
              {t.value !== 'all' && counts && <span className="filter-count">{counts[t.value]}</span>}
            </button>
          ))}
        </div>
      </div>

      {settings?.mode === 'off' && (
        <p className="muted" style={{ marginTop: 0 }}>
          Prescription checks are off, so checkout does not ask for one. Turn them on in the settings below.
        </p>
      )}
      {(err || list.error) && <div className="err" role="alert">{err || prescriptionErrorMessage(list.error)}</div>}

      {list.isLoading || !role ? (
        <TableCardSkeleton headers={['Customer', 'Order', 'File', 'Status', 'Received']} rows={5} />
      ) : items.length === 0 ? (
        <p className="muted">{tab === 'pending' ? 'Nothing waiting for review.' : 'Nothing here.'}</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Order</th>
                <th>File</th>
                <th>Status</th>
                <th>Received</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td>
                    <b>{p.customer.name ?? p.customer.email ?? 'Customer'}</b>
                    <div className="muted">
                      {[p.customer.email, p.customer.phone].filter(Boolean).join(' · ') || '—'}
                    </div>
                  </td>
                  <td>
                    {p.order ? (
                      <>
                        <Link to={`/orders/${p.order.id}`}>{p.order.orderNumber ?? 'Order'}</Link>
                        <div className="muted">
                          {[p.order.paymentStatus, p.order.fulfillmentStatus]
                            .filter(Boolean)
                            .join(' · ')
                            .replace(/_/g, ' ')}
                        </div>
                      </>
                    ) : (
                      <span className="muted">Not used yet</span>
                    )}
                  </td>
                  <td>
                    {fileKind(p.mimeType)}
                    <div className="muted">{fileSize(p.sizeBytes)}</div>
                  </td>
                  <td>
                    <span className={`badge ${BADGE[p.status]}`}>{STATUS_LABEL[p.status]}</span>
                    {p.status === 'approved' && p.validUntil && (
                      <div className="muted">Valid until {calendarDay(p.validUntil)}</div>
                    )}
                    {p.status === 'rejected' && p.rejectionReason && (
                      <div className="muted">{p.rejectionReason}</div>
                    )}
                    {p.reviewedAt && (
                      <div className="muted">
                        {p.reviewerName ? `${p.reviewerName}, ` : ''}
                        {day(p.reviewedAt)}
                      </div>
                    )}
                  </td>
                  <td className="muted">{day(p.createdAt)}</td>
                  <td>
                    <div className="row-actions">
                      <button className="btn btn-sm" onClick={() => view(p)} disabled={opening === p.id}>
                        {opening === p.id ? 'Opening…' : 'View file'}
                      </button>
                      {p.status !== 'approved' && (
                        <button className="btn btn-sm btn-primary" onClick={() => setApproving(p)}>
                          Approve
                        </button>
                      )}
                      {p.status !== 'rejected' && (
                        <button className="btn btn-sm btn-danger" onClick={() => setRejecting(p)}>
                          {p.status === 'approved' ? 'Revoke' : 'Reject'}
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
      {list.hasNextPage && (
        <div style={{ marginTop: 12 }}>
          <button className="btn btn-ghost" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
            {list.isFetchingNextPage ? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}

      {canReview && <SettingsCard />}

      {approving && (
        <ApproveModal
          prescription={approving}
          validityDays={settings?.validityDays ?? 180}
          onClose={() => setApproving(null)}
        />
      )}
      {rejecting && <RejectModal prescription={rejecting} onClose={() => setRejecting(null)} />}
    </>
  );
}

function ApproveModal({
  prescription,
  validityDays,
  onClose,
}: {
  prescription: AdminPrescription;
  validityDays: number;
  onClose: () => void;
}) {
  const approve = useApprovePrescription();
  const [validUntil, setValidUntil] = useState(() => istDatePlus(validityDays));
  const [err, setErr] = useState('');
  const [dateErr, setDateErr] = useState('');
  const today = istDatePlus(0);
  const latest = istDatePlus(730);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const problem = checkIsoDate(validUntil, { min: today, max: latest });
    setDateErr(problem ?? '');
    if (problem) return;
    try {
      await approve.mutateAsync({ id: prescription.id, validUntil });
      onClose();
    } catch (e2) {
      setErr(prescriptionErrorMessage(e2));
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal-panel" onSubmit={submit}>
        <h3>Approve prescription</h3>
        <p className="muted" style={{ fontSize: 13 }}>
          {prescription.order
            ? `Order ${prescription.order.orderNumber ?? ''} can ship once this is approved. `
            : ''}
          The customer can use it for new orders until the date below.
        </p>
        <div className="field" data-error={dateErr || undefined}>
          <label htmlFor="rx-valid-until">Valid until</label>
          <input
            id="rx-valid-until"
            className="input"
            type="date"
            min={today}
            max={latest}
            value={validUntil}
            aria-invalid={dateErr ? true : undefined}
            onChange={(e) => {
              setValidUntil(e.target.value);
              if (dateErr) setDateErr('');
            }}
            required
          />
        </div>
        {err && <div className="err" role="alert">{err}</div>}
        <div className="row-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={approve.isPending || !validUntil}>
            {approve.isPending ? 'Approving…' : 'Approve'}
          </button>
        </div>
      </form>
    </div>
  );
}

function RejectModal({ prescription, onClose }: { prescription: AdminPrescription; onClose: () => void }) {
  const reject = useRejectPrescription();
  const [preset, setPreset] = useState(REJECT_REASONS[0]!);
  const [other, setOther] = useState('');
  const [err, setErr] = useState('');
  const reason = preset === 'other' ? other.trim() : preset;
  const revoking = prescription.status === 'approved';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    try {
      await reject.mutateAsync({ id: prescription.id, reason });
      onClose();
    } catch (e2) {
      setErr(prescriptionErrorMessage(e2));
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal-panel" onSubmit={submit}>
        <h3>{revoking ? 'Revoke approval' : 'Reject prescription'}</h3>
        <p className="muted" style={{ fontSize: 13 }}>
          The customer sees this reason. Say what to fix and leave out anything medical.
          {prescription.order ? ' An order using it that has not shipped stays on hold.' : ''}
        </p>
        <div className="field">
          <label htmlFor="rx-reason">Reason</label>
          <select id="rx-reason" value={preset} onChange={(e) => setPreset(e.target.value)}>
            {REJECT_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
            <option value="other">Other…</option>
          </select>
        </div>
        {preset === 'other' && (
          <div className="field">
            <input
              className="input"
              aria-label="Other reason"
              {...requiredText}
              value={other}
              maxLength={200}
              onChange={(e) => setOther(e.target.value)}
              autoFocus
            />
          </div>
        )}
        {err && <div className="err" role="alert">{err}</div>}
        <div className="row-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-danger" disabled={reject.isPending || !reason}>
            {reject.isPending ? 'Saving…' : revoking ? 'Revoke' : 'Reject'}
          </button>
        </div>
      </form>
    </div>
  );
}

const RADIO_LABEL: React.CSSProperties = {
  display: 'flex',
  gap: 10,
  alignItems: 'flex-start',
  textTransform: 'none',
  letterSpacing: 0,
  fontSize: 13.5,
  fontWeight: 400,
  color: 'inherit',
  cursor: 'pointer',
};

function SettingsCard() {
  // Whether prescription-only items need a reviewed prescription is an owner decision
  // (settings.payment on the API); managers see the settings read-only.
  const { role } = useAuth();
  const canEdit = role === 'owner';
  const { data: settings, error } = usePrescriptionSettings();
  const save = useSavePrescriptionSettings();
  const [mode, setMode] = useState<PrescriptionMode>('off');
  const [validityDays, setValidityDays] = useState('180');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Seeded when the stored values change, not on every refetch, so an edit in progress survives.
  const seed = settings ? `${settings.mode}:${settings.validityDays}` : '';
  useEffect(() => {
    if (!settings) return;
    setMode(settings.mode);
    setValidityDays(String(settings.validityDays));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed]);

  const days = Number(validityDays);
  // Checked as it is typed: the Save button follows it.
  const daysErr = checkWholeNumber(validityDays, { min: 1, max: 730 });
  const daysValid = !daysErr;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await save.mutateAsync({ mode, validityDays: days });
      setMsg({ ok: true, text: 'Saved.' });
    } catch (e2) {
      setMsg({ ok: false, text: prescriptionErrorMessage(e2) });
    }
  }

  return (
    <form className="card" style={{ padding: 24, marginTop: 24, maxWidth: 640 }} onSubmit={submit}>
      <h3 style={{ marginTop: 0 }}>Prescription checks</h3>
      <p className="muted" style={{ fontSize: 12, marginTop: 0 }}>
        Applies to products marked prescription-only. Customers must be signed in to upload a prescription.
        {!canEdit && ' Only the store owner can change these settings.'}
      </p>
      {error && <div className="err" role="alert">{prescriptionErrorMessage(error)}</div>}
      <fieldset disabled={!canEdit} style={{ border: 'none', padding: 0, margin: 0 }}>
        <div className="field" role="radiogroup" aria-label="Mode">
          {MODES.map((m) => (
            <label key={m.value} style={RADIO_LABEL}>
              <input
                type="radio"
                name="rx-mode"
                value={m.value}
                checked={mode === m.value}
                onChange={() => setMode(m.value)}
                style={{ marginTop: 3 }}
              />
              <span>
                <b>{m.label}</b>
                <span className="muted" style={{ display: 'block', fontSize: 12.5 }}>
                  {m.help}
                </span>
              </span>
            </label>
          ))}
        </div>
        <div className="field" style={{ maxWidth: 220 }} data-error={daysErr || undefined}>
          <label htmlFor="rx-validity">Approval valid for (days)</label>
          <input
            id="rx-validity"
            className="input"
            {...fieldAttrs.wholeNumber}
            required
            maxLength={3}
            value={validityDays}
            aria-invalid={daysErr ? true : undefined}
            onChange={(e) => setValidityDays(e.target.value)}
          />
        </div>
      </fieldset>
      {msg && <div className={msg.ok ? 'ok' : 'err'}>{msg.text}</div>}
      {canEdit && (
        <button className="btn btn-primary" disabled={save.isPending || !daysValid || !settings}>
          {save.isPending ? 'Saving…' : 'Save'}
        </button>
      )}
    </form>
  );
}
