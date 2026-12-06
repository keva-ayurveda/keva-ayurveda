import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarClock, Inbox, MessageCircleQuestion, Search, SearchX, X, type LucideIcon } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { APPOINTMENT_FLAGS, useAppointments, useFeatureFlags, useUpdateAppointment } from '../lib/queries';
import type {
  AdminAppointment,
  AppointmentKind,
  AppointmentNotificationEntry,
  AppointmentStatus,
  AppointmentUpdate,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { TableCardSkeleton } from '../components/Skeleton';
import EmptyState from '../components/EmptyState';
import { useDebounced } from './blog/useDebounced';

/**
 * Bookings, enquiries and call-back requests from the WhatsApp menu, the website form and the
 * website chat.
 * Every role can see them (to call a customer back); owners and managers confirm, reschedule and
 * close them. Confirming tells the customer on WhatsApp when it can, and says "Call the customer"
 * when it can't.
 */

const FILTERS: { label: string; key: string; status?: string; kind?: string; icon: LucideIcon }[] = [
  { label: 'Upcoming', key: 'upcoming', status: 'new,confirmed', icon: CalendarClock },
  { label: 'Enquiries', key: 'enquiries', kind: 'enquiry,callback', icon: MessageCircleQuestion },
  { label: 'All', key: 'all', icon: Inbox },
];

const KIND_LABELS: Record<AppointmentKind, string> = {
  appointment: 'Appointment',
  enquiry: 'Enquiry',
  callback: 'Call-back',
};

const SOURCE_LABELS: Record<AdminAppointment['source'], string> = {
  whatsapp: 'WhatsApp',
  website: 'Website',
  chatbot: 'Website chat',
};
const sourceLabel = (source: AdminAppointment['source']) => SOURCE_LABELS[source] ?? 'WhatsApp';

/** The longest search text the API accepts. */
const SEARCH_MAX = 80;

/** Reuses the shared badge palette: amber = waiting on us, green = booked, red = missed, grey = closed. */
function statusBadge(status: AppointmentStatus): string {
  if (status === 'new') return 'draft';
  if (status === 'confirmed') return 'active';
  if (status === 'no_show') return 'failed';
  return 'archived';
}

/** Why the customer wasn't told on WhatsApp, as staff read it. */
const REASONS: Record<string, string> = {
  opted_out: 'The customer replied STOP to WhatsApp messages.',
  not_allowlisted: 'The number is not in WHATSAPP_TEST_RECIPIENTS (test mode).',
  no_phone: 'There is no phone number and the customer has not messaged in the last 24 hours.',
  not_configured: 'WhatsApp is not set up for this store.',
  send_failed: 'WhatsApp did not accept the message.',
  opt_out_check_failed: "The customer's WhatsApp opt-out could not be checked.",
};

const dateOnly = (d: string | null) =>
  d
    ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      })
    : '—';

// Appointment times are the store's wall clock in India (Asia/Kolkata, UTC+05:30, no daylight
// saving), whatever time zone the staff member's computer is in: the customer is told the same
// IST time on WhatsApp (formatWhen in the API).
const IST_OFFSET_MS = 330 * 60_000;

const dateTime = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      })
    : '—';

/** ISO → the IST `YYYY-MM-DDTHH:mm` a datetime-local input shows; else the preferred date at 10:00. */
function toIstInput(iso: string | null, fallbackDate: string | null): string {
  if (iso) {
    const t = new Date(iso).getTime();
    if (!Number.isNaN(t)) return new Date(t + IST_OFFSET_MS).toISOString().slice(0, 16);
  }
  return fallbackDate ? `${fallbackDate}T10:00` : '';
}

/** A datetime-local value (`YYYY-MM-DDTHH:mm[:ss]`) read as IST wall time → UTC ISO, or null. */
function istInputToIso(value: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(:\d{2})?$/.exec(value);
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}${m[3] ?? ':00'}+05:30`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** "+91 98765 43210"-ish → digits for a wa.me link. */
const waLink = (phone: string) => `https://wa.me/${phone.replace(/\D/g, '')}`;

/** Menu answers worth showing: everything except the engine's own `_` keys. */
function answerRows(answers: AdminAppointment['answers']): [string, string][] {
  if (!answers) return [];
  return Object.entries(answers)
    .filter(([k]) => !k.startsWith('_'))
    .map(([k, v]) => {
      const text = v && typeof v === 'object' && 'title' in v ? String((v as { title: unknown }).title) : String(v);
      return [k.replace(/_/g, ' '), text];
    });
}

function notificationsOf(answers: AdminAppointment['answers']): AppointmentNotificationEntry[] {
  const list = answers?._notifications;
  return Array.isArray(list) ? (list as AppointmentNotificationEntry[]) : [];
}

function Detail({ appt, canManage, onClose }: { appt: AdminAppointment; canManage: boolean; onClose: () => void }) {
  const update = useUpdateAppointment();
  const [when, setWhen] = useState(() => toIstInput(appt.confirmedFor, appt.preferredDate));
  const [location, setLocation] = useState(appt.location ?? '');
  const [note, setNote] = useState(appt.note ?? '');
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  async function run(patch: AppointmentUpdate, done: string) {
    setErr('');
    setOk('');
    try {
      const res = await update.mutateAsync({ id: appt.id, patch });
      if (res.notified === true) {
        setOk(res.channel === 'session' ? `${done} · WhatsApp message sent` : `${done} · WhatsApp template sent`);
      } else if (res.notified === false) {
        setErr(`${done}, but the customer was not told. Call the customer. ${REASONS[res.reason ?? ''] ?? ''}`.trim());
      } else {
        setOk(done);
      }
    } catch (e) {
      const msg = String(e);
      setErr(msg.includes('confirmed_for_required') ? 'Pick a date and time first.' : msg);
    }
  }

  function confirm() {
    if (!when) {
      setErr('Pick a date and time first.');
      return;
    }
    const at = istInputToIso(when);
    if (!at) {
      setErr('That date and time is not valid.');
      return;
    }
    void run(
      { status: 'confirmed', confirmedFor: at, location: location.trim() || null },
      appt.status === 'confirmed' ? 'Rescheduled' : 'Confirmed',
    );
  }

  const busy = update.isPending;
  const open = appt.status === 'new' || appt.status === 'confirmed';
  const rows = answerRows(appt.answers);
  const sent = notificationsOf(appt.answers);

  return (
    <div className="card" style={{ padding: 20 }} aria-label="Appointment details">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', gap: 8 }}>
        <h3 style={{ marginTop: 0 }}>
          {appt.name?.trim() || 'Customer'}{' '}
          <span className={`badge ${statusBadge(appt.status)}`}>{appt.status.replace(/_/g, ' ')}</span>
        </h3>
        <button type="button" className="btn btn-ghost" aria-label="Close details" onClick={onClose}>
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      {err && <div className="err">{err}</div>}
      {ok && <div className="ok">{ok}</div>}

      <p style={{ margin: '0 0 12px' }}>
        {appt.phone ? (
          <>
            <a href={waLink(appt.phone)} target="_blank" rel="noopener noreferrer">
              WhatsApp +{appt.phone.replace(/\D/g, '')}
            </a>
            {' · '}
            <a href={`tel:+${appt.phone.replace(/\D/g, '')}`}>Call</a>
          </>
        ) : (
          <span className="muted">No phone number</span>
        )}
        {appt.email && (
          <>
            <br />
            <a href={`mailto:${appt.email}`}>{appt.email}</a>
          </>
        )}
      </p>

      <table>
        <tbody>
          <tr>
            <td className="muted">Type</td>
            <td>
              {KIND_LABELS[appt.kind] ?? appt.kind} · {sourceLabel(appt.source)}
            </td>
          </tr>
          <tr>
            <td className="muted">Preferred date</td>
            <td>{dateOnly(appt.preferredDate)}</td>
          </tr>
          {appt.confirmedFor && (
            <tr>
              <td className="muted">Confirmed for</td>
              <td>
                <b>{dateTime(appt.confirmedFor)}</b>
              </td>
            </tr>
          )}
          <tr>
            <td className="muted">Location</td>
            <td>{appt.location ?? '—'}</td>
          </tr>
          <tr>
            <td className="muted">Topic</td>
            <td>{appt.topic ?? '—'}</td>
          </tr>
          {appt.heardFrom && (
            <tr>
              <td className="muted">Heard about us</td>
              <td>{appt.heardFrom}</td>
            </tr>
          )}
          {rows.map(([k, v]) => (
            <tr key={k}>
              <td className="muted" style={{ textTransform: 'capitalize' }}>
                {k}
              </td>
              <td>{v}</td>
            </tr>
          ))}
          <tr>
            <td className="muted">Received</td>
            <td>{dateTime(appt.createdAt)}</td>
          </tr>
        </tbody>
      </table>

      {sent.length > 0 && (
        <>
          <h4 style={{ margin: '16px 0 6px' }}>Messages to the customer</h4>
          <ul className="muted" style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
            {sent.map((n) => (
              <li key={`${n.key}:${n.at}`}>
                {n.kind === 'reminder' ? 'Reminder' : 'Confirmation'} · {dateTime(n.at)} ·{' '}
                <span className={`badge ${n.outcome === 'sending' ? 'queued' : n.outcome}`}>{n.outcome}</span>
                {n.reason ? ` ${REASONS[n.reason] ?? n.reason}` : ''}
              </li>
            ))}
          </ul>
        </>
      )}

      {canManage ? (
        <div style={{ marginTop: 16 }}>
          {open && (
            <>
              <div className="field">
                <label htmlFor="appt-when">{appt.status === 'confirmed' ? 'Move to' : 'Confirm for'}</label>
                <input
                  id="appt-when"
                  className="input"
                  type="datetime-local"
                  value={when}
                  onChange={(e) => setWhen(e.target.value)}
                />
                <span className="field-hint">India time (IST). The customer is told on WhatsApp.</span>
              </div>
              <div className="field">
                <label htmlFor="appt-location">Location</label>
                <input
                  id="appt-location"
                  className="input"
                  value={location}
                  maxLength={120}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={confirm}>
                  {appt.status === 'confirmed' ? 'Reschedule' : 'Confirm'}
                </button>
                {appt.status === 'confirmed' && (
                  <>
                    <button type="button" className="btn" disabled={busy} onClick={() => run({ status: 'completed' }, 'Marked completed')}>
                      Completed
                    </button>
                    <button type="button" className="btn" disabled={busy} onClick={() => run({ status: 'no_show' }, 'Marked no-show')}>
                      No-show
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Cancel this appointment? The customer is not messaged.')) {
                      void run({ status: 'cancelled' }, 'Cancelled');
                    }
                  }}
                >
                  Cancel
                </button>
              </div>
            </>
          )}
          <div className="field">
            <label htmlFor="appt-note">Note</label>
            <textarea
              id="appt-note"
              rows={3}
              maxLength={2000}
              value={note}
              placeholder="Visible to staff only"
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <button
            type="button"
            className="btn"
            disabled={busy || note === (appt.note ?? '')}
            onClick={() => run({ note: note.trim() || null }, 'Note saved')}
          >
            Save note
          </button>
        </div>
      ) : (
        <>
          {appt.note && (
            <p className="muted" style={{ marginBottom: 0 }}>
              Staff note: {appt.note}
            </p>
          )}
          <p className="muted" style={{ marginBottom: 0 }}>
            Only an owner or manager can confirm or close appointments.
          </p>
        </>
      )}
    </div>
  );
}

export default function Appointments() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id');
  const [filterKey, setFilterKey] = useState(selectedId ? 'all' : 'upcoming');
  const filter = FILTERS.find((f) => f.key === filterKey) ?? FILTERS[0]!;
  // Shown while the website form (`appointments`) or the WhatsApp menu (`whatsapp_bot`) is on.
  const { data: flags, error: flagsError } = useFeatureFlags();
  const featureOn = flags
    ? flags.some((f) => (APPOINTMENT_FLAGS as readonly string[]).includes(f.key) && f.enabled)
    : undefined;

  // The search lives in the URL as `q`, beside the bell's `id`, so a reload keeps it. The box holds
  // what is being typed; the URL (and so the request) follows once typing pauses.
  const urlQ = (params.get('q') ?? '').slice(0, SEARCH_MAX);
  const [q, setQ] = useState(urlQ);
  const typed = useDebounced(q.trim(), 300);
  const urlQRef = useRef(urlQ);
  urlQRef.current = urlQ;
  const writeParam = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (value) p.set(key, value);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );
  useEffect(() => {
    if (typed !== urlQRef.current) writeParam('q', typed);
    // Only a settled search writes to the URL.
  }, [typed]);
  // The URL changed from outside the box (back button, a link to this page): show that search.
  useEffect(() => {
    if (urlQ !== typed) setQ(urlQ);
  }, [urlQ]);
  const clearSearch = () => {
    setQ('');
    writeParam('q', null);
  };

  const {
    data: items = [],
    isLoading: loading,
    isPlaceholderData,
    error,
  } = useAppointments({ status: filter.status, kind: filter.kind, q: urlQ }, featureOn === true);
  const { role } = useAuth();
  const canManage = role === 'owner' || role === 'manager';

  const selected = useMemo(() => items.find((a) => a.id === selectedId) ?? null, [items, selectedId]);
  const select = (id: string | null) => writeParam('id', id);

  // Opened from the bell on a booking this tab doesn't list (a closed one, an enquiry): show All.
  useEffect(() => {
    // Not while searching: a search that leaves the open row out must not change the tab.
    if (selectedId && !loading && !isPlaceholderData && !selected && !urlQ && filterKey !== 'all') setFilterKey('all');
  }, [selectedId, loading, isPlaceholderData, selected, urlQ, filterKey]);

  const table = (
    <div className="card">
      <table aria-busy={isPlaceholderData}>
        <thead>
          <tr>
            <th>Preferred date</th>
            <th>Name</th>
            <th>Phone</th>
            <th>Location</th>
            <th>Topic</th>
            <th>Source</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr
              key={a.id}
              style={{
                cursor: 'pointer',
                background: a.id === selectedId ? 'color-mix(in srgb, var(--ink) 5%, transparent)' : undefined,
              }}
              onClick={() => select(a.id)}
            >
              <td>
                <b>{a.confirmedFor ? dateTime(a.confirmedFor) : dateOnly(a.preferredDate)}</b>
                {a.kind !== 'appointment' && <div className="muted">{KIND_LABELS[a.kind] ?? a.kind}</div>}
              </td>
              <td>{a.name ?? '—'}</td>
              <td>
                {a.phone ? (
                  <a
                    href={waLink(a.phone)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                  >
                    +{a.phone.replace(/\D/g, '')}
                  </a>
                ) : (
                  '—'
                )}
              </td>
              <td>{a.location ?? '—'}</td>
              <td className="muted">{a.topic ?? '—'}</td>
              <td className="muted">{sourceLabel(a.source)}</td>
              <td>
                <span className={`badge ${statusBadge(a.status)}`}>{a.status.replace(/_/g, ' ')}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  if (featureOn === undefined) {
    return (
      <>
        <div className="topbar">
          <h1>Appointments</h1>
        </div>
        {flagsError ? (
          <div className="err">{String(flagsError)}</div>
        ) : (
          <TableCardSkeleton headers={['Preferred date', 'Name', 'Phone', 'Location', 'Status']} rows={6} />
        )}
      </>
    );
  }
  if (!featureOn) {
    return (
      <>
        <div className="topbar">
          <h1>Appointments</h1>
        </div>
        <p className="muted">
          Appointments are off for this store. Ask your developer to switch on &ldquo;Website bookings&rdquo; or
          &ldquo;WhatsApp menu and bookings&rdquo;.
        </p>
      </>
    );
  }

  return (
    <>
      <div className="topbar">
        <h1>Appointments</h1>
        <div className="topbar-actions" style={{ flex: '1 1 320px' }}>
          <div className="search-field">
            <Search size={15} aria-hidden="true" />
            {/* Not type="search": its built-in clear button would sit beside the one below. */}
            <input
              className="input"
              type="text"
              inputMode="search"
              enterKeyHint="search"
              autoComplete="off"
              aria-label="Search appointments"
              placeholder="Search by mobile number or name"
              maxLength={SEARCH_MAX}
              style={{ paddingRight: q ? 40 : undefined }}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            {q && (
              <button
                type="button"
                className="icon-btn"
                aria-label="Clear search"
                style={{ position: 'absolute', right: 2, top: '50%', transform: 'translateY(-50%)' }}
                onClick={clearSearch}
              >
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="filters" role="group" aria-label="Filter appointments">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                className={`btn ${filterKey === f.key ? 'btn-primary' : 'btn-ghost'}`}
                aria-pressed={filterKey === f.key}
                onClick={() => setFilterKey(f.key)}
              >
                <f.icon size={14} aria-hidden="true" />
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {error && <div className="err">{String(error)}</div>}
      {loading ? (
        <TableCardSkeleton headers={['Preferred date', 'Name', 'Phone', 'Location', 'Status']} rows={6} />
      ) : items.length === 0 && urlQ ? (
        !error && (
          <EmptyState
            card
            icon={SearchX}
            title="No appointments match"
            action={
              <>
                <button type="button" className="btn" onClick={clearSearch}>
                  Clear search
                </button>
                {filterKey !== 'all' && (
                  <button type="button" className="btn btn-ghost" onClick={() => setFilterKey('all')}>
                    Search in All
                  </button>
                )}
              </>
            }
          >
            Nothing in “{filter.label}” matches “{urlQ}”. Try a mobile number or a name.
          </EmptyState>
        )
      ) : items.length === 0 ? (
        <p className="muted">{filterKey === 'upcoming' ? 'No appointments waiting.' : 'Nothing here.'}</p>
      ) : selected ? (
        <div className="detail-grid">
          {table}
          {/* Keyed so a different row opens with its own values, not the last one's edits. */}
          <Detail key={selected.id} appt={selected} canManage={canManage} onClose={() => select(null)} />
        </div>
      ) : (
        table
      )}
    </>
  );
}
