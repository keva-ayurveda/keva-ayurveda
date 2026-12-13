import { useId, useState } from 'react';
import { Search, SearchX, Users } from 'lucide-react';
import {
  useYogaAccess,
  useYogaCourses,
  useYogaEnrolments,
  yogaError,
  type EnrolmentStatus,
  type YogaCustomer,
  type YogaEnrolment,
} from '../../lib/yoga-api';
import { useAuth } from '../../lib/auth';
import { TableCardSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import { useDebounced } from '../blog/useDebounced';
import { ConfirmDialog } from './YogaDialogs';
import YogaTabs from './YogaTabs';

const SEARCH_MAX = 100;
const HEADERS = ['Customer', 'Course', 'Status', 'Paid until', 'Days completed'];
const STATUS_LABEL: Record<EnrolmentStatus, string> = { pending: 'Pending', active: 'Active', cancelled: 'Ended' };
const STATUS_BADGE: Record<EnrolmentStatus, string> = { pending: 'draft', active: 'active', cancelled: 'archived' };

export const dateOnly = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
    : 'Not set';

export function customerLabel(c: YogaCustomer): string {
  return c.name || c.email || c.phone || 'Unknown customer';
}

export default function YogaEnrolments() {
  const { role } = useAuth();
  const canManage = role === 'owner' || role === 'manager';
  const [q, setQ] = useState('');
  const [courseId, setCourseId] = useState('');
  const [status, setStatus] = useState('');
  const dq = useDebounced(q.trim(), 300);
  const { data: courses = [] } = useYogaCourses();
  const { data, isLoading, isPlaceholderData, error, refetch } = useYogaEnrolments({ q: dq, courseId, status });
  const [dialog, setDialog] = useState<{ kind: 'grant' | 'end'; e: YogaEnrolment } | null>(null);
  const uid = useId();
  const items = data ?? [];
  const filtered = !!(dq || courseId || status);

  return (
    <>
      <div className="topbar">
        <h1>
          Yoga
          {!isLoading && items.length > 0 && (
            <span className="topbar-count">
              {items.length} {items.length === 1 ? 'enrolment' : 'enrolments'}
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
          <label htmlFor={`${uid}-q`} className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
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
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <label htmlFor={`${uid}-c`} className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
          Course
        </label>
        <select id={`${uid}-c`} value={courseId} onChange={(e) => setCourseId(e.target.value)} style={{ width: 'auto' }}>
          <option value="">All courses</option>
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
        <label htmlFor={`${uid}-s`} className="sr-only" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
          Status
        </label>
        <select id={`${uid}-s`} value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto' }}>
          <option value="">Any status</option>
          {(Object.keys(STATUS_LABEL) as EnrolmentStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <div className="err" role="alert">
          <span>Enrolments could not be loaded. {yogaError(error).message}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
      {isLoading ? (
        <TableCardSkeleton headers={HEADERS} rows={6} />
      ) : items.length === 0 ? (
        !error && (
          <EmptyState card icon={filtered ? SearchX : Users} title={filtered ? 'No enrolments match' : 'No enrolments yet'}>
            {filtered ? 'Try a different name, number, course or status.' : 'People who buy or are given a course appear here.'}
          </EmptyState>
        )
      ) : (
        <div className="card">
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
              {items.map((e) => (
                <tr key={e.id}>
                  <td>
                    <b>{customerLabel(e.customer)}</b>
                    <div className="muted">{[e.customer.email, e.customer.phone].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td>{e.courseTitle}</td>
                  <td>
                    <span className={`badge ${STATUS_BADGE[e.status]}`}>{STATUS_LABEL[e.status]}</span>
                    {e.status === 'active' && !e.usable && <div className="muted">Expired</div>}
                  </td>
                  <td>{dateOnly(e.endsAt)}</td>
                  <td>
                    {e.completedDays}
                    {e.lengthDays ? ` of ${e.lengthDays}` : ''}
                  </td>
                  {canManage && (
                    <td>
                      <div className="row-actions">
                        <button type="button" className="btn btn-sm" onClick={() => setDialog({ kind: 'grant', e })}>
                          Grant access
                        </button>
                        {e.status !== 'cancelled' && (
                          <button type="button" className="btn btn-sm btn-danger" onClick={() => setDialog({ kind: 'end', e })}>
                            End access
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {dialog && <AccessDialog kind={dialog.kind} enrolment={dialog.e} onClose={() => setDialog(null)} />}
    </>
  );
}

function AccessDialog({ kind, enrolment, onClose }: { kind: 'grant' | 'end'; enrolment: YogaEnrolment; onClose: () => void }) {
  const uid = useId();
  const access = useYogaAccess();
  const [days, setDays] = useState('7');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const n = Number(days);
  const daysOk = /^\d+$/.test(days.trim()) && n >= 1 && n <= 3650;
  const valid = reason.trim().length > 0 && (kind === 'end' || daysOk);

  async function confirm() {
    setErr('');
    try {
      await access.mutateAsync({
        id: enrolment.id,
        body: kind === 'grant' ? { action: 'grant', days: n, reason: reason.trim() } : { action: 'end', reason: reason.trim() },
      });
      onClose();
    } catch (e) {
      setErr(yogaError(e).message);
    }
  }

  return (
    <ConfirmDialog
      title={kind === 'grant' ? 'Grant access' : 'End access'}
      confirmLabel={kind === 'grant' ? 'Grant access' : 'End access'}
      danger={kind === 'end'}
      busy={access.isPending}
      error={err}
      confirmDisabled={!valid}
      onConfirm={() => void confirm()}
      onClose={onClose}
    >
      <p>
        <b>{customerLabel(enrolment.customer)}</b>, {enrolment.courseTitle}
        <br />
        Paid until: {dateOnly(enrolment.endsAt)} ({STATUS_LABEL[enrolment.status]})
      </p>
      <p className="yoga-note">
        {kind === 'grant'
          ? 'Adds days of access. If access is still running the days are added to the end date; otherwise they start today. '
          : 'Access stops straight away. '}
        This does not refund anything. Refunds are made in the Razorpay dashboard.
      </p>
      {kind === 'grant' && (
        <div className="field">
          <label htmlFor={`${uid}-d`}>Days to add (1 to 3650)</label>
          <input id={`${uid}-d`} className="input" autoFocus inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} aria-invalid={!daysOk} />
          {!daysOk && <span className="yoga-cell-err">Enter a whole number from 1 to 3650.</span>}
        </div>
      )}
      <div className="field">
        <label htmlFor={`${uid}-r`}>Reason (required, kept in the audit log)</label>
        <textarea id={`${uid}-r`} rows={3} maxLength={500} autoFocus={kind === 'end'} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
    </ConfirmDialog>
  );
}
