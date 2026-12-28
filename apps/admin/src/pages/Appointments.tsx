import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { BellDot, CalendarClock, Inbox, Mail, Search, SearchX, X, type LucideIcon } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { PhoneIcon, WhatsAppIcon } from '../components/ContactIcons';
import { ConsultationBadge } from './consultation/ConsultationBadge'; // consultation (client module, see CONSULTATION.md)
import { EnquiryTagBadge } from './appointments/EnquiryTagBadge'; // appointments (Keva-owned module, see APPOINTMENTS.md)
import { APPOINTMENT_FLAGS, useAppointments, useFeatureFlags, useUpdateAppointment } from '../lib/queries';
import type {
  AdminAppointment,
  AppointmentKind,
  AppointmentNotificationEntry,
  AppointmentStatus,
  AppointmentUpdate,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { fieldAttrs, requiredText } from '../lib/field-attrs';
import { TableCardSkeleton } from '../components/Skeleton';
import EmptyState from '../components/EmptyState';
import { useDebounced } from './blog/useDebounced';
// appointments (Keva-owned module, see APPOINTMENTS.md)
import { DATE_PRESETS, LOCATION_OPTIONS, dateRange, isDatePreset, isIsoDate, locationParam } from './appointments/filters';
import { ConsentRows } from './appointments/ConsentRows';
import { keepMeridiem } from '../components/inventory/format';

/**
 * Bookings from the WhatsApp menu, the website form and the website chat. Enquiries and call-back
 * requests have their own page (Appointments → Enquiries in the sidebar) and are not listed here.
 * Every role can see them (to call a customer back); owners and managers confirm, reschedule and
 * close them. Confirming tells the customer on WhatsApp when it can, and says "Call the customer"
 * when it can't.
 */

const FILTERS: { label: string; key: string; status?: string; icon: LucideIcon }[] = [
  // Nobody has acted on these yet: the admin's inbox, and where the page opens.
  { label: 'New', key: 'new', status: 'new', icon: BellDot },
  { label: 'Upcoming', key: 'upcoming', status: 'new,confirmed', icon: CalendarClock },
  { label: 'All', key: 'all', icon: Inbox },
];

/** Bookings only: enquiries and call-backs are on the Enquiries page. */
const KIND = 'appointment';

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
const SOURCES = Object.keys(SOURCE_LABELS) as AdminAppointment['source'][];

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
    ? keepMeridiem(new Date(iso).toLocaleString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
        timeZone: 'Asia/Kolkata',
      }))
    : '—';

/** The IST day and the IST time of an instant, for the list's two-line "When" cell. */
const dayIst = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const timeIst = (iso: string) =>
  keepMeridiem(new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }));

/** The IST wall time now, as a datetime-local value (`YYYY-MM-DDTHH:mm`): the earliest an appointment can be confirmed for. */
function nowIstInput(): string {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 16);
}

const NOTE_MAX = fieldAttrs.note.maxLength;

const PAST_MSG = 'That time has already passed. Pick a time from now on.';

/** The earliest time staff may pick: now, or the start of the day the customer booked when that is later. */
function earliestIstInput(bookedDate: string | null): string {
  const now = nowIstInput();
  const booked = bookedDate ? `${bookedDate}T00:00` : '';
  return booked > now ? booked : now;
}

/** Why a picked time is refused, or '' when it is fine. */
function tooEarly(value: string, bookedDate: string | null): string {
  const picked = value.slice(0, 16);
  if (!picked || picked >= earliestIstInput(bookedDate)) return '';
  if (picked < nowIstInput()) return PAST_MSG;
  return beforeBookedMsg(bookedDate);
}

const beforeBookedMsg = (bookedDate: string | null) =>
  `The customer booked ${dateOnly(bookedDate)}. Pick that day or later.`;

/**
 * ISO → the IST `YYYY-MM-DDTHH:mm` a datetime-local input shows; else the preferred date at 10:00,
 * or the next full hour when that slot has already passed (never a time in the past).
 */
function toIstInput(iso: string | null, fallbackDate: string | null): string {
  if (iso) {
    const t = new Date(iso).getTime();
    if (!Number.isNaN(t)) return new Date(t + IST_OFFSET_MS).toISOString().slice(0, 16);
  }
  if (!fallbackDate) return '';
  const slot = `${fallbackDate}T10:00`;
  if (slot >= nowIstInput()) return slot;
  const next = new Date(Date.now() + IST_OFFSET_MS);
  next.setUTCMinutes(0, 0, 0);
  next.setUTCHours(next.getUTCHours() + 1);
  return next.toISOString().slice(0, 16);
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
  /**
   * The saved note is shown as text; the box below it starts empty and adds to it. Edit loads the saved note into
   * the box to change or remove it. `savedNote` follows a save at once, before the list has been fetched again.
   */
  const [savedNote, setSavedNote] = useState(appt.note?.trim() ?? '');
  useEffect(() => setSavedNote(appt.note?.trim() ?? ''), [appt.note]);
  const [note, setNote] = useState('');
  const [editingNote, setEditingNote] = useState(false);
  /** The whole note as it would be saved now. */
  const nextNote = editingNote ? note.trim() : [savedNote, note.trim()].filter(Boolean).join('\n');
  const noteChanged = nextNote !== savedNote;
  const noteRoom = editingNote || !savedNote ? NOTE_MAX : Math.max(0, NOTE_MAX - savedNote.length - 1);
  const [err, setErr] = useState('');
  /** What is wrong with the date and time picked, shown under that field. */
  const [whenErr, setWhenErr] = useState('');
  const [ok, setOk] = useState('');

  async function run(patch: AppointmentUpdate, done: string) {
    setErr('');
    setOk('');
    try {
      // What is typed in the note box is saved with any change, then the box is emptied.
      const res = await update.mutateAsync({ id: appt.id, patch: noteChanged ? { ...patch, note: nextNote || null } : patch });
      setSavedNote(nextNote);
      setNote('');
      setEditingNote(false);
      if (res.notified === true) {
        setOk(res.channel === 'session' ? `${done} · WhatsApp message sent` : `${done} · WhatsApp template sent`);
      } else if (res.notified === false) {
        setErr(`${done}, but the customer was not told. Call the customer. ${REASONS[res.reason ?? ''] ?? ''}`.trim());
      } else {
        setOk(done);
      }
    } catch (e) {
      const msg = String(e);
      // The API's own refusals of the time go under the field; anything else is a banner.
      if (msg.includes('confirmed_for_required')) setWhenErr('Pick a date and time first.');
      else if (msg.includes('confirmed_for_past')) setWhenErr(PAST_MSG);
      else if (msg.includes('confirmed_for_before_booked')) setWhenErr(beforeBookedMsg(appt.preferredDate));
      else setErr(msg);
    }
  }

  /** Confirm / Reschedule is active only with a real date and time, not before now or the booked day, and a location. */
  const at = istInputToIso(when);
  const canConfirm = at !== null && !tooEarly(when, appt.preferredDate) && location.trim() !== '';

  function confirm() {
    setWhenErr('');
    if (!at || !location.trim()) return;
    // Checked again here: the time can pass while the panel sits open with the button active.
    const early = tooEarly(when, appt.preferredDate);
    if (early) {
      setWhenErr(early);
      return;
    }
    void run(
      { status: 'confirmed', confirmedFor: at, location: location.trim() },
      appt.status === 'confirmed' ? 'Rescheduled' : 'Confirmed',
    );
  }

  const busy = update.isPending;
  const open = appt.status === 'new' || appt.status === 'confirmed';
  const rows = answerRows(appt.answers);
  const sent = notificationsOf(appt.answers);
  const who = appt.name?.trim() || 'Customer';
  const digits = appt.phone ? appt.phone.replace(/\D/g, '') : '';

  return (
    <aside className="card split-panel" aria-label={`Appointment: ${who}`}>
      <div className="panel-head">
        <div className="panel-head-text">
          <h2 className="panel-title">
            <span className="panel-title-text" title={who}>
              {who}
            </span>
            <span className={`badge ${statusBadge(appt.status)}`}>{appt.status.replace(/_/g, ' ')}</span>
            {/* consultation (client module, see CONSULTATION.md) */}
            <ConsultationBadge answers={appt.answers} />
            {/* appointments (Keva-owned module, see APPOINTMENTS.md) */}
            <EnquiryTagBadge answers={appt.answers} />
          </h2>
          <p className="panel-meta">
            {KIND_LABELS[appt.kind] ?? appt.kind} · {sourceLabel(appt.source)} · received {dateTime(appt.createdAt)}
          </p>
        </div>
        <button type="button" className="icon-btn" aria-label="Close details" onClick={onClose}>
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {(err || ok) && (
        <div className="panel-section" role="status">
          {err && <div className="err">{err}</div>}
          {ok && <div className="ok">{ok}</div>}
        </div>
      )}

      <div className="panel-section panel-actions">
        {digits ? (
          <>
            <a className="btn btn-sm" href={waLink(digits)} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon size={15} />+{digits}
            </a>
            <a className="btn btn-sm" href={`tel:+${digits}`}>
              <PhoneIcon size={15} />
              Call
            </a>
          </>
        ) : (
          <span className="muted">No phone number</span>
        )}
        {appt.email && (
          <a className="btn btn-sm" href={`mailto:${appt.email}`} title={appt.email}>
            <Mail size={14} aria-hidden="true" />
            Email
          </a>
        )}
      </div>

      <div className="panel-section">
        <dl className="kv">
          {appt.confirmedFor && (
            <>
              <dt>Confirmed for</dt>
              <dd>
                <b>{dateTime(appt.confirmedFor)}</b>
              </dd>
            </>
          )}
          <dt>Preferred date</dt>
          <dd>{dateOnly(appt.preferredDate)}</dd>
          <dt>Location</dt>
          <dd>{appt.location ?? '—'}</dd>
          <dt>Topic</dt>
          <dd>{appt.topic ?? '—'}</dd>
          {appt.heardFrom && (
            <>
              <dt>Heard about us</dt>
              <dd>{appt.heardFrom}</dd>
            </>
          )}
          {rows.map(([k, v]) => (
            <Fragment key={k}>
              <dt className="cap">{k}</dt>
              <dd>{v}</dd>
            </Fragment>
          ))}
          {appt.email && (
            <>
              <dt>Email</dt>
              <dd>
                <a href={`mailto:${appt.email}`}>{appt.email}</a>
              </dd>
            </>
          )}
          {/* appointments (Keva-owned module, see APPOINTMENTS.md) */}
          <ConsentRows item={appt} />
        </dl>
      </div>

      {sent.length > 0 && (
        <div className="panel-section">
          <h3 className="panel-label">Messages to the customer</h3>
          <ul className="msg-log">
            {sent.map((n) => (
              <li key={`${n.key}:${n.at}`}>
                <span className="msg-line">
                  {n.kind === 'reminder' ? 'Reminder' : 'Confirmation'}
                  <span className="muted">· {dateTime(n.at)}</span>
                  <span className={`badge ${n.outcome === 'sending' ? 'queued' : n.outcome}`}>{n.outcome}</span>
                </span>
                {n.reason && <span className="msg-why">{REASONS[n.reason] ?? n.reason}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {canManage ? (
        <>
          {open && (
            <div className="panel-section">
              <h3 className="panel-label">{appt.status === 'confirmed' ? 'Reschedule' : 'Confirm'}</h3>
              <div className="field" data-error={whenErr || undefined}>
                <label htmlFor="appt-when">{appt.status === 'confirmed' ? 'Move to' : 'Confirm for'}</label>
                <input
                  id="appt-when"
                  className="input"
                  type="datetime-local"
                  min={earliestIstInput(appt.preferredDate)}
                  required
                  value={when}
                  aria-invalid={whenErr ? true : undefined}
                  onChange={(e) => {
                    setWhen(e.target.value);
                    setWhenErr(tooEarly(e.target.value, appt.preferredDate));
                  }}
                />
                <span className="field-hint">India time (IST), not before now or the booked day. The customer is told on WhatsApp.</span>
              </div>
              <div className="field">
                <label htmlFor="appt-location">Location</label>
                <input
                  id="appt-location"
                  className="input"
                  {...fieldAttrs.line}
                  {...requiredText}
                  maxLength={120}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                />
              </div>
              <div className="panel-actions end">{/* CTAs on the right (appointments, Keva-owned module, see APPOINTMENTS.md) */}
                <button type="button" className="btn btn-primary" disabled={busy || !canConfirm} onClick={confirm}>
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
                {/* beside Confirm, solid red (appointments, Keva-owned module, see APPOINTMENTS.md) */}
                <button
                  type="button"
                  className="btn btn-danger-solid"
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
            </div>
          )}
          <div className="panel-section">
            <div className="field">
              <label htmlFor="appt-note">{editingNote ? 'Edit staff note' : 'Staff note'}</label>
              {savedNote && !editingNote && (
                <div className="saved-note">
                  <p>{savedNote}</p>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => {
                      // Anything already typed is kept, under the saved note.
                      setNote(nextNote);
                      setEditingNote(true);
                    }}
                  >
                    Edit
                  </button>
                </div>
              )}
              <textarea
                id="appt-note"
                rows={2}
                {...fieldAttrs.note}
                maxLength={noteRoom}
                value={note}
                placeholder={savedNote && !editingNote ? 'Add to the note. Visible to staff only' : 'Visible to staff only'}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <div className="panel-actions end">
              {editingNote && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={() => {
                    setNote('');
                    setEditingNote(false);
                  }}
                >
                  Discard changes
                </button>
              )}
              <button
                type="button"
                className={noteChanged ? 'btn btn-primary btn-sm' : 'btn btn-sm'}
                disabled={busy || !noteChanged}
                onClick={() => run({ note: nextNote || null }, 'Note saved')}
              >
                Save note
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="panel-section">
          {appt.note && <p style={{ margin: '0 0 6px' }}>Staff note: {appt.note}</p>}
          <p className="muted" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>
            Only an owner or manager can confirm or close appointments.
          </p>
        </div>
      )}
    </aside>
  );
}

export default function Appointments() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id');
  const [filterKey, setFilterKey] = useState(selectedId ? 'all' : 'new');
  // WhatsApp / Website / Website chat, kept in the URL like the search.
  const sourceParam = params.get('source') ?? '';
  const source = (SOURCES as string[]).includes(sourceParam) ? sourceParam : '';
  const filter = FILTERS.find((f) => f.key === filterKey) ?? FILTERS[0]!;
  // Location (a branch id) and Date (a preset, with `from`/`to` for chosen dates), kept in the URL like Source.
  const locParam = params.get('location') ?? '';
  const locId = LOCATION_OPTIONS.some((o) => o.id === locParam) ? locParam : '';
  const location = locationParam(locId);
  const dateParam = params.get('date') ?? '';
  const datePreset = isDatePreset(dateParam) ? dateParam : '';
  const customFrom = params.get('from') ?? '';
  const customTo = params.get('to') ?? '';
  const range = dateRange(datePreset, { from: customFrom, to: customTo });
  const filtered = !!(source || locId || datePreset);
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
  const writeParams = (values: Record<string, string | null>) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        for (const [k, v] of Object.entries(values)) {
          if (v) p.set(k, v);
          else p.delete(k);
        }
        return p;
      },
      { replace: true },
    );
  const clearFilters = () => writeParams({ source: null, location: null, date: null, from: null, to: null });

  const {
    data: items = [],
    isLoading: loading,
    isPlaceholderData,
    error,
  } = useAppointments({ status: filter.status, kind: KIND, source, location, ...range, q: urlQ }, featureOn === true);
  // The count on the New tab (the same request as the tab itself when it is open).
  const { data: newItems } = useAppointments({ status: 'new', kind: KIND, source, location, ...range }, featureOn === true);
  const newCount = newItems?.length ?? 0;
  const { role } = useAuth();
  const canManage = role === 'owner' || role === 'manager';

  const selected = useMemo(() => items.find((a) => a.id === selectedId) ?? null, [items, selectedId]);
  const select = (id: string | null) => writeParam('id', id);

  // Opened from the bell on a booking this tab or these filters don't list (a closed one): show All, unfiltered.
  useEffect(() => {
    // Not while searching: a search that leaves the open row out must not change the tab.
    if (selectedId && !loading && !isPlaceholderData && !selected && !urlQ && (filterKey !== 'all' || filtered)) {
      setFilterKey('all');
      clearFilters();
    }
  }, [selectedId, loading, isPlaceholderData, selected, urlQ, filterKey, filtered]);

  const table = (
    <div className="card">
      <table className="fit-table" aria-busy={isPlaceholderData}>
        <thead>
          <tr>
            <th>When</th>
            <th className="col-fill">Customer</th>
            <th>Location</th>
            <th className="col-opt">Topic</th>
            <th>Source</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr
              key={a.id}
              className={`row-link${a.id === selectedId ? ' is-selected' : ''}`}
              tabIndex={0}
              aria-current={a.id === selectedId ? 'true' : undefined}
              onClick={() => select(a.id)}
              onKeyDown={(e) => {
                if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  select(a.id);
                }
              }}
            >
              <td>
                {a.kind !== 'appointment' && !a.confirmedFor && !a.preferredDate ? (
                  // An enquiry has no day: say what it is about instead (the menu choice it came from).
                  <>
                    <span className="cell-main">{KIND_LABELS[a.kind] ?? a.kind}</span>
                    <span className="cell-sub">{a.topic ?? '—'}</span>
                  </>
                ) : (
                  <>
                    <span className="cell-main">{a.confirmedFor ? dayIst(a.confirmedFor) : dateOnly(a.preferredDate)}</span>
                    <span className="cell-sub">
                      {a.kind !== 'appointment'
                        ? (KIND_LABELS[a.kind] ?? a.kind)
                        : a.confirmedFor
                          ? timeIst(a.confirmedFor)
                          : 'Preferred day'}
                    </span>
                  </>
                )}
              </td>
              <td className="col-fill">
                <span className="cell-main">{a.name?.trim() || '—'}</span>
                {/* Plain text: a click anywhere on the row opens the panel, which has the WhatsApp and Call buttons. */}
                {a.phone && <span className="cell-sub">+{a.phone.replace(/\D/g, '')}</span>}
              </td>
              <td className="truncate" title={a.location ?? undefined}>
                {a.location ?? '—'}
              </td>
              <td className="col-opt muted">{a.topic ?? '—'}</td>
              {/* Always shown (not col-opt), so staff can tell WhatsApp from the website with the panel open. */}
              <td className="nowrap">{sourceLabel(a.source)}</td>
              <td>
                <span className={`badge ${statusBadge(a.status)}`}>{a.status.replace(/_/g, ' ')}</span>
                {/* consultation (client module, see CONSULTATION.md) */}
                <ConsultationBadge answers={a.answers} />
                {/* appointments (Keva-owned module, see APPOINTMENTS.md) */}
                <EnquiryTagBadge answers={a.answers} />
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
          <div className="err" role="alert">{String(flagsError)}</div>
        ) : (
          <TableCardSkeleton headers={['When', 'Customer', 'Location', 'Source', 'Status']} rows={6} />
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
      <div className="topbar appt-topbar">
        <h1>Appointments</h1>
        {/* The heading on its own line; search, filters and tabs on one line below it.
            appointments (Keva-owned module, see APPOINTMENTS.md) */}
        <div className={`topbar-actions appt-toolbar${datePreset === 'custom' ? ' has-dates' : ''}`}>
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
          <label htmlFor="appt-source" className="sr-only">
            Source
          </label>
          <select
            id="appt-source"
            className="appt-source"
            value={source}
            onChange={(e) => writeParam('source', e.target.value || null)}
          >
            <option value="">All sources</option>
            {SOURCES.map((s) => (
              <option key={s} value={s}>
                {SOURCE_LABELS[s]}
              </option>
            ))}
          </select>
          {/* appointments (Keva-owned module, see APPOINTMENTS.md) */}
          <label htmlFor="appt-location-filter" className="sr-only">
            Location
          </label>
          <select
            id="appt-location-filter"
            className="appt-source"
            value={locId}
            onChange={(e) => writeParam('location', e.target.value || null)}
          >
            <option value="">All locations</option>
            {LOCATION_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <label htmlFor="appt-date" className="sr-only">
            Date
          </label>
          <select
            id="appt-date"
            className="appt-source"
            value={datePreset}
            onChange={(e) => {
              const v = e.target.value;
              // Chosen dates start from today, so the two boxes are never empty and confusing.
              if (v === 'custom') writeParams({ date: v, from: isIsoDate(customFrom) ? customFrom : range.from ?? null, to: isIsoDate(customTo) ? customTo : range.to ?? null });
              else writeParams({ date: v || null, from: null, to: null });
            }}
          >
            {DATE_PRESETS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
          {datePreset === 'custom' && (
            <div className="appt-dates" role="group" aria-label="Dates">
              <label className="sr-only" htmlFor="appt-from">
                From
              </label>
              <input
                id="appt-from"
                className="input"
                type="date"
                value={customFrom}
                max={customTo || undefined}
                onChange={(e) => writeParam('from', e.target.value || null)}
              />
              <span aria-hidden="true">–</span>
              <label className="sr-only" htmlFor="appt-to">
                To
              </label>
              <input
                id="appt-to"
                className="input"
                type="date"
                value={customTo}
                min={customFrom || undefined}
                onChange={(e) => writeParam('to', e.target.value || null)}
              />
            </div>
          )}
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
                {f.key === 'new' && newCount > 0 && (
                  <span className="filter-count" aria-label={`${newCount} new`}>
                    {newCount >= 200 ? '200+' : newCount}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
        {/* A line of its own under the bar, always the same height, so turning a filter on or off moves nothing. */}
        <div className="appt-clear-row">
          {filtered && (
            <button type="button" className="appt-clear" onClick={clearFilters}>
              <X size={12} aria-hidden="true" />
              Clear filters
            </button>
          )}
        </div>
      </div>
      {error && <div className="err" role="alert">{String(error)}</div>}
      {loading ? (
        <TableCardSkeleton headers={['When', 'Customer', 'Location', 'Source', 'Status']} rows={6} />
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
      ) : items.length === 0 && filtered ? (
        !error && (
          <EmptyState
            card
            icon={SearchX}
            title="No appointments match these filters"
            action={
              <button type="button" className="btn" onClick={clearFilters}>
                Clear filters
              </button>
            }
          >
            Nothing in “{filter.label}” for the chosen source, location or dates.
          </EmptyState>
        )
      ) : items.length === 0 ? (
        <p className="muted">
          {filterKey === 'new'
            ? 'No new bookings. You’re all caught up.'
            : filterKey === 'upcoming'
              ? 'No appointments waiting.'
              : 'Nothing here.'}
        </p>
      ) : selected ? (
        <div className="split">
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
