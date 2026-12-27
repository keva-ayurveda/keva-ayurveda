import { useId, useState } from 'react';
import { Copy, Receipt, Search, SearchX } from 'lucide-react';
import { checkEmail, checkPersonName, checkPhoneAny, htmlPattern, personNameRe } from '@store/core';
import { fieldAttrs } from '../../lib/field-attrs';
import {
  rupees,
  useCancelYogaEnrolment,
  useRemoveAurevaAccess,
  useResendToAureva,
  useYogaCourses,
  useYogaPayments,
  yogaError,
  type AurevaStatus,
  type PaymentStatus,
  type YogaPaymentRow,
} from '../../lib/yoga-api';
import { useAuth } from '../../lib/auth';
import { TableCardSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import { useDebounced } from '../blog/useDebounced';
import { ConfirmDialog } from './YogaDialogs';
import YogaTabs from './YogaTabs';
import { keepMeridiem } from '../../components/inventory/format';

const SEARCH_MAX = 100;
const HEADERS = ['Paid on', 'Patient', 'Course', 'Amount', 'Payment', 'Aureva'];

/**
 * A patient's name as Aureva takes it: the shared name rule (letters, spaces, dots, apostrophes, hyphens), but
 * up to 120 characters, the API's limit, where the shared rule stops at 80. Derived from the one rule, not retyped.
 */
const PATIENT_NAME_MAX = 120;
const PATIENT_NAME_PATTERN = htmlPattern(personNameRe(PATIENT_NAME_MAX));
const checkPatientName = (value: string): string | null => checkPersonName(value, { max: PATIENT_NAME_MAX });
/** The longest cancellation reason the API keeps. */
const REASON_MAX = 500;
const SR_ONLY = { position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' } as const;

const PAYMENT_LABEL: Record<PaymentStatus, string> = { created: 'Not paid', captured: 'Paid', failed: 'Failed' };
const PAYMENT_BADGE: Record<PaymentStatus, string> = { created: 'draft', captured: 'active', failed: 'failed' };

export const AUREVA_LABEL: Record<AurevaStatus, string> = {
  none: 'Not sent',
  pending: 'Sending',
  enrolled: 'Enrolled',
  already_enrolled: 'Already had this course at Aureva: check for refund',
  failed: 'Failed',
};
const AUREVA_BADGE: Record<AurevaStatus, string> = {
  none: 'draft',
  pending: 'queued',
  enrolled: 'active',
  already_enrolled: 'failed',
  failed: 'failed',
};

/** Staff wording for the result of asking Aureva to end access after a cancel. `failed` rows can be tried again. */
export function removalText(word: string | null): { text: string; failed: boolean } | null {
  if (!word) return null;
  if (word === 'removed') return { text: 'Access removed at Aureva', failed: false };
  if (word === 'not_sent') return { text: 'Never sent to Aureva: nothing to remove', failed: false };
  if (word === 'not_enrolled') return { text: 'Aureva has no Keva enrolment for this patient and course', failed: false };
  if (word === 'conflict')
    return { text: 'Not removed: the patient may also have access directly from Aureva. Email Aureva.', failed: true };
  const why = word.startsWith('failed:') ? aurevaReasonText(word.slice(7)) : word;
  return { text: `Access not removed at Aureva${why ? `: ${why}` : ''}`, failed: true };
}

const dateOnly = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });

/** Staff wording for the fixed reason words the API stores; unknown words are shown as they are. */
export function aurevaReasonText(code: string | null): string | null {
  if (!code) return null;
  if (code === 'unknown_course') return 'Aureva does not know this course ID';
  if (code === 'unauthorized') return 'Aureva rejected our key';
  if (code === 'no_course_id') return 'Course has no Aureva ID';
  if (code === 'no_patient_details') return 'Name or email missing';
  if (code === 'no_details') return 'Email or Aureva course ID missing';
  if (code === 'no_payment') return 'No paid payment to send';
  if (code === 'not_configured') return 'Aureva address and key are not set on the server';
  if (code === 'timeout' || code === 'network' || code === 'bad_body' || /^http_5\d\d$/.test(code)) return 'Aureva did not answer correctly';
  return code;
}

const dateTime = (iso: string | null) =>
  iso
    ? keepMeridiem(new Date(iso).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      }))
    : 'Not set';

const patientLabel = (r: Pick<YogaPaymentRow, 'patientName' | 'patientEmail' | 'patientPhone'>) =>
  r.patientName || r.patientEmail || r.patientPhone || 'Unknown patient';

export default function YogaPayments() {
  const { role } = useAuth();
  const canManage = role === 'owner' || role === 'manager';
  const [q, setQ] = useState('');
  const [courseId, setCourseId] = useState('');
  const [status, setStatus] = useState('');
  const [aureva, setAureva] = useState('');
  const dq = useDebounced(q.trim(), 300);
  const { data: courses = [] } = useYogaCourses();
  const { data, isLoading, isPlaceholderData, error, refetch } = useYogaPayments({ q: dq, courseId, status, aureva });
  const [dialog, setDialog] = useState<{ kind: 'resend' | 'cancel'; row: YogaPaymentRow } | null>(null);
  const remove = useRemoveAurevaAccess();
  async function removeAgain(row: YogaPaymentRow) {
    setDone(null);
    try {
      const fresh = await remove.mutateAsync(row.enrolmentId);
      const r = removalText(fresh.aurevaRemoval);
      setDone({ text: `${patientLabel(row)}, ${row.courseTitle}: ${r?.text ?? 'done'}.`, failed: !!r?.failed });
    } catch (e) {
      setDone({ text: yogaError(e).message, failed: true });
    }
  }
  // The last action's result; `failed` shows it as an error. Cleared when the filters change or another action starts.
  const [done, setDone] = useState<{ text: string; failed: boolean } | null>(null);
  const onFilter = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    setDone(null);
    set(e.target.value);
  };
  const uid = useId();
  const items = data ?? [];
  const filtered = !!(dq || courseId || status || aureva);

  return (
    <>
      <div className="topbar">
        <h1>
          Yoga
          {!isLoading && items.length > 0 && (
            <span className="topbar-count">
              {items.length} {items.length === 1 ? 'payment' : 'payments'}
            </span>
          )}
        </h1>
        <div className="topbar-actions">
          <YogaTabs />
        </div>
      </div>
      <div className="card-toolbar" role="search">
        <div className="search-field">
          <Search size={15} aria-hidden="true" />
          <label htmlFor={`${uid}-q`} style={SR_ONLY}>
            Search by name, email or mobile number
          </label>
          <input
            id={`${uid}-q`}
            className="input"
            type="text"
            inputMode="search"
            autoComplete="off"
            maxLength={SEARCH_MAX}
            placeholder="Name, email or mobile number"
            value={q}
            onChange={onFilter(setQ)}
          />
        </div>
        <label htmlFor={`${uid}-c`} style={SR_ONLY}>
          Course
        </label>
        <select id={`${uid}-c`} value={courseId} onChange={onFilter(setCourseId)} style={{ width: 'auto' }}>
          <option value="">All courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        <label htmlFor={`${uid}-s`} style={SR_ONLY}>
          Payment status
        </label>
        <select id={`${uid}-s`} value={status} onChange={onFilter(setStatus)} style={{ width: 'auto' }}>
          <option value="">Any payment status</option>
          {(Object.keys(PAYMENT_LABEL) as PaymentStatus[]).map((s) => (
            <option key={s} value={s}>
              {PAYMENT_LABEL[s]}
            </option>
          ))}
        </select>
        <label htmlFor={`${uid}-a`} style={SR_ONLY}>
          Aureva status
        </label>
        <select id={`${uid}-a`} value={aureva} onChange={onFilter(setAureva)} style={{ width: 'auto' }}>
          <option value="">Any Aureva status</option>
          {(Object.keys(AUREVA_LABEL) as AurevaStatus[]).map((s) => (
            <option key={s} value={s}>
              {AUREVA_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      {done &&
        (done.failed ? (
          <div className="err" role="alert">
            <span>{done.text}</span>
          </div>
        ) : (
          <div className="ok" role="status">
            {done.text}
          </div>
        ))}
      {error && (
        <div className="err" role="alert">
          <span>Payments could not be loaded. {yogaError(error).message}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
      {isLoading ? (
        <TableCardSkeleton headers={HEADERS} rows={6} />
      ) : items.length === 0 ? (
        !error && (
          <EmptyState card icon={filtered ? SearchX : Receipt} title={filtered ? 'No payments match' : 'No payments yet'}>
            {filtered ? 'Try a different name, number, course or status.' : 'Course payments appear here once customers start buying.'}
          </EmptyState>
        )
      ) : (
        <div className="card yoga-scroll">
          <table aria-busy={isPlaceholderData}>
            <thead>
              <tr>
                {HEADERS.map((h) => (
                  <th key={h}>{h}</th>
                ))}
                {canManage && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <PaymentRow key={r.paymentId} r={r} canManage={canManage} removing={remove.isPending} onRemove={() => void removeAgain(r)} onAction={(kind) => {
                    setDone(null);
                    setDialog({ kind, row: r });
                  }} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dialog?.kind === 'resend' && (
        <ResendDialog
          row={dialog.row}
          onClose={() => setDialog(null)}
          onDone={(m) => {
            setDone(m);
            setDialog(null);
          }}
        />
      )}
      {dialog?.kind === 'cancel' && (
        <CancelDialog
          row={dialog.row}
          onClose={() => setDialog(null)}
          onDone={(m) => {
            setDone(m);
            setDialog(null);
          }}
        />
      )}
    </>
  );
}

function PaymentRow({
  r,
  canManage,
  removing,
  onRemove,
  onAction,
}: {
  r: YogaPaymentRow;
  canManage: boolean;
  removing: boolean;
  onRemove: () => void;
  onAction: (k: 'resend' | 'cancel') => void;
}) {
  const active = r.enrolmentStatus === 'active';
  const cancelled = r.enrolmentStatus === 'cancelled';
  const removal = cancelled ? removalText(r.aurevaRemoval) : null;
  const ended = active && !!r.endsAt && new Date(r.endsAt).getTime() <= Date.now();
  const reason = r.aurevaStatus === 'failed' || r.aurevaStatus === 'pending' ? aurevaReasonText(r.aurevaError) : null;
  return (
    <tr>
      <td>{dateTime(r.paidAt)}</td>
      <td>
        <b>{patientLabel(r)}</b>
        <div className="muted">{[r.patientEmail, r.patientPhone].filter(Boolean).join(' · ')}</div>
      </td>
      <td>{r.courseTitle}</td>
      <td>
        {rupees(r.amount)}
        <div className="muted">
          {r.months} {r.months === 1 ? 'month' : 'months'}
        </div>
      </td>
      <td>
        <span className={`badge ${PAYMENT_BADGE[r.paymentStatus]}`}>{PAYMENT_LABEL[r.paymentStatus]}</span>
        {r.enrolmentStatus === 'cancelled' && <div className="muted">Cancelled</div>}
        {r.providerPaymentId && <CopyId value={r.providerPaymentId} />}
      </td>
      <td>
        <span className={`badge ${AUREVA_BADGE[r.aurevaStatus]}`}>{AUREVA_LABEL[r.aurevaStatus]}</span>
        {r.aurevaStatus === 'enrolled' && r.aurevaCourseStatus && (
          <div className="muted">{r.aurevaCourseStatus === 'live' ? 'Course is live' : 'Course is coming soon'}</div>
        )}
        {reason && <div className="muted">{reason}</div>}
        {r.paymentStatus === 'captured' && r.aurevaSentAt && <div className="muted">This payment sent {dateTime(r.aurevaSentAt)}</div>}
        {active && r.endsAt && (
          <div className="muted">
            {ended ? 'Access ended' : 'Access until'} {dateOnly(r.endsAt)}
          </div>
        )}
        {active && r.aurevaEmailSent === false && <div className="muted">Aureva's login email failed: the customer is shown the password link</div>}
        {removal && <div className="muted">{removal.text}</div>}
        {r.aurevaAttempts > 0 && (
          <div className="muted">
            {r.aurevaAttempts} {r.aurevaAttempts === 1 ? 'attempt' : 'attempts'}, last {dateTime(r.aurevaLastAttemptAt)}
          </div>
        )}
      </td>
      {canManage && (
        <td>
          {active && (
            <div className="row-actions">
              <button type="button" className="btn btn-sm" onClick={() => onAction('resend')}>
                Send to Aureva again
              </button>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => onAction('cancel')}>
                Mark cancelled
              </button>
            </div>
          )}
          {cancelled && removal?.failed && (
            <div className="row-actions">
              <button type="button" className="btn btn-sm" disabled={removing} onClick={onRemove}>
                Remove access again
              </button>
            </div>
          )}
        </td>
      )}
    </tr>
  );
}

function CopyId({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked: the ID is still on screen to select by hand.
    }
  }
  return (
    <div className="yoga-pay-id">
      <code>{value}</code>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => void copy()} aria-label={`Copy payment ID ${value}`}>
        <Copy size={12} aria-hidden="true" />
        <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  );
}

function ResendDialog({
  row,
  onClose,
  onDone,
}: {
  row: YogaPaymentRow;
  onClose: () => void;
  onDone: (result: { text: string; failed: boolean }) => void;
}) {
  const uid = useId();
  const resend = useResendToAureva();
  const [name, setName] = useState(row.patientName ?? '');
  const [email, setEmail] = useState(row.patientEmail ?? '');
  const [phone, setPhone] = useState(row.patientPhone ?? '');
  const [err, setErr] = useState('');
  const [errors, setErrors] = useState<{ name?: string; email?: string; phone?: string }>({});

  async function confirm() {
    setErr('');
    const problems = {
      name: checkPatientName(name) ?? undefined,
      email: checkEmail(email) ?? undefined,
      phone: checkPhoneAny(phone) ?? undefined,
    };
    setErrors(problems);
    if (problems.name || problems.email || problems.phone) return;
    try {
      const fresh = await resend.mutateAsync({
        id: row.enrolmentId,
        body: { name: name.trim(), email: email.trim(), phone: phone.trim() },
      });
      if (fresh.aurevaStatus === 'failed') {
        const why = aurevaReasonText(fresh.aurevaError);
        onDone({ text: `Aureva did not accept the enrolment for ${patientLabel(row)}${why ? `: ${why}` : ''}.`, failed: true });
      } else {
        onDone({ text: `Sent to Aureva for ${patientLabel(row)}: ${AUREVA_LABEL[fresh.aurevaStatus]}.`, failed: false });
      }
    } catch (e) {
      setErr(yogaError(e).message);
    }
  }

  return (
    <ConfirmDialog
      title="Send to Aureva again"
      confirmLabel="Send to Aureva"
      danger={false}
      busy={resend.isPending}
      error={err}
      onConfirm={() => void confirm()}
      onClose={onClose}
    >
      <p>
        <b>{row.courseTitle}</b>, {rupees(row.amount)}
        <br />
        Current Aureva status: {AUREVA_LABEL[row.aurevaStatus]}
      </p>
      <p className="yoga-note">Correct the details if they were wrong. They are saved, then sent to Aureva now.</p>
      <div className="field" data-error={errors.name}>
        <label htmlFor={`${uid}-n`}>Name</label>
        <input
          id={`${uid}-n`}
          className="input"
          {...fieldAttrs.personName}
          maxLength={PATIENT_NAME_MAX}
          pattern={PATIENT_NAME_PATTERN}
          autoComplete="off"
          required
          autoFocus
          value={name}
          aria-invalid={errors.name ? true : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setErrors((er) => ({ ...er, name: undefined }));
          }}
        />
      </div>
      <div className="field" data-error={errors.email}>
        <label htmlFor={`${uid}-e`}>Email</label>
        <input
          id={`${uid}-e`}
          className="input"
          {...fieldAttrs.email}
          autoComplete="off"
          required
          value={email}
          aria-invalid={errors.email ? true : undefined}
          onChange={(e) => {
            setEmail(e.target.value);
            setErrors((er) => ({ ...er, email: undefined }));
          }}
        />
      </div>
      <div className="field" data-error={errors.phone}>
        <label htmlFor={`${uid}-p`}>Phone</label>
        <input
          id={`${uid}-p`}
          className="input"
          {...fieldAttrs.phone}
          autoComplete="off"
          required
          value={phone}
          aria-invalid={errors.phone ? true : undefined}
          onChange={(e) => {
            setPhone(e.target.value);
            setErrors((er) => ({ ...er, phone: undefined }));
          }}
        />
      </div>
    </ConfirmDialog>
  );
}

function CancelDialog({
  row,
  onClose,
  onDone,
}: {
  row: YogaPaymentRow;
  onClose: () => void;
  onDone: (result: { text: string; failed: boolean }) => void;
}) {
  const uid = useId();
  const cancel = useCancelYogaEnrolment();
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');

  async function confirm() {
    setErr('');
    try {
      const fresh = await cancel.mutateAsync({ id: row.enrolmentId, reason: reason.trim() });
      const r = removalText(fresh.aurevaRemoval);
      onDone({ text: `Marked cancelled: ${patientLabel(row)}, ${row.courseTitle}. ${r?.text ?? ''}${r ? '.' : ''}`, failed: !!r?.failed });
    } catch (e) {
      setErr(yogaError(e).message);
    }
  }

  return (
    <ConfirmDialog
      title="Mark cancelled"
      confirmLabel="Mark cancelled"
      busy={cancel.isPending}
      error={err}
      confirmDisabled={reason.trim().length === 0}
      onConfirm={() => void confirm()}
      onClose={onClose}
    >
      <p>
        <b>{patientLabel(row)}</b>, {row.courseTitle}
      </p>
      <p className="yoga-note">This asks Aureva to end the patient's access now; their progress is kept. It does not refund the payment: refund in Razorpay separately. If a monthly payment simply stopped, do nothing: access ends by itself.</p>
      <div className="field">
        <label htmlFor={`${uid}-r`}>Reason (required, kept in the audit log)</label>
        <textarea id={`${uid}-r`} rows={3} required maxLength={REASON_MAX} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </ConfirmDialog>
  );
}
