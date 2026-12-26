import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { BellDot, Inbox, Mail, MessageCircleQuestion, Search, SearchX, X, type LucideIcon } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { PhoneIcon, WhatsAppIcon } from '../../components/ContactIcons';
import { APPOINTMENT_FLAGS, useAppointments, useFeatureFlags, useUpdateAppointment } from '../../lib/queries';
import { useAuth } from '../../lib/auth';
import { fieldAttrs } from '../../lib/field-attrs';
import { TableCardSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import { useDebounced } from '../blog/useDebounced';
import { ConsentRows } from '../appointments/ConsentRows';
import type { AdminAppointment, AppointmentStatus, AppointmentUpdate } from '../../lib/api';
import { keepMeridiem } from '../../components/inventory/format';

/**
 * Enquiries (client module, see FRANCHISE.md): the enquiries and call-back requests on a page of their own under
 * Appointments in the sidebar, beside Franchise enquiries. The same rows as the Appointments page's "Enquiries"
 * filter, read and updated through the same calls (lib/queries.ts); nothing in the engine changes for it.
 */

/** What this page lists: everything that is not a booking. */
const KINDS = 'enquiry,callback';

const FILTERS: { label: string; key: string; status?: string; icon: LucideIcon }[] = [
  // Nobody has acted on these yet: where the page opens.
  { label: 'New', key: 'new', status: 'new', icon: BellDot },
  { label: 'All', key: 'all', icon: Inbox },
];

const KIND_LABELS: Record<string, string> = { enquiry: 'Enquiry', callback: 'Call-back request' };
const SOURCE_LABELS: Record<string, string> = { whatsapp: 'WhatsApp', website: 'Website', chatbot: 'Website chat' };
const SOURCES = Object.keys(SOURCE_LABELS);
/** An enquiry is never "confirmed" for a time, so staff see plain words for the states it does reach. */
const STATUS_LABELS: Record<AppointmentStatus, string> = {
  new: 'New',
  confirmed: 'Confirmed',
  completed: 'Handled',
  no_show: 'No-show',
  cancelled: 'Closed',
};
const STATUS_BADGE: Record<AppointmentStatus, string> = {
  new: 'draft',
  confirmed: 'active',
  completed: 'active',
  no_show: 'archived',
  cancelled: 'archived',
};

const HEADERS = ['Received', 'Customer', 'About', 'Source', 'Status'];
const SEARCH_MAX = 80;

const dateTime = (iso: string) =>
  keepMeridiem(new Date(iso).toLocaleString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }));
const day = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' });
const time = (iso: string) => keepMeridiem(new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }));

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

function Detail({ item, canManage, onClose }: { item: AdminAppointment; canManage: boolean; onClose: () => void }) {
  const update = useUpdateAppointment();
  const [note, setNote] = useState(item.note ?? '');
  /** The note differs from the saved one: Save note turns solid (spaces at the ends are not a change). */
  const noteChanged = note.trim() !== (item.note ?? '').trim();
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const busy = update.isPending;
  const who = item.name || (item.phone ? `+${item.phone.replace(/\D/g, '')}` : 'Customer');
  const digits = item.phone ? item.phone.replace(/\D/g, '') : '';
  const answers = answerRows(item.answers);

  async function run(patch: AppointmentUpdate, done: string) {
    setErr('');
    setOk('');
    try {
      await update.mutateAsync({ id: item.id, patch });
      setOk(done);
    } catch (e) {
      setErr(String(e));
    }
  }

  return (
    <aside className="card split-panel" aria-label={`Enquiry: ${who}`}>
      <div className="panel-head">
        <div className="panel-head-text">
          <h2 className="panel-title">
            <span className="panel-title-text" title={who}>
              {who}
            </span>
            <span className={`badge ${STATUS_BADGE[item.status]}`}>{STATUS_LABELS[item.status]}</span>
          </h2>
          <p className="panel-meta">
            {KIND_LABELS[item.kind] ?? item.kind} · {SOURCE_LABELS[item.source] ?? item.source} · received {dateTime(item.createdAt)}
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
            <a className="btn btn-sm" href={`https://wa.me/${digits}`} target="_blank" rel="noopener noreferrer">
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
        {item.email && (
          <a className="btn btn-sm" href={`mailto:${item.email}`} title={item.email}>
            <Mail size={14} aria-hidden="true" />
            Email
          </a>
        )}
      </div>

      <div className="panel-section">
        <h3 className="panel-label">Enquiry</h3>
        <dl className="kv">
          {item.topic && (
            <>
              <dt>About</dt>
              <dd style={{ whiteSpace: 'pre-wrap' }}>{item.topic}</dd>
            </>
          )}
          {item.location && (
            <>
              <dt>Location</dt>
              <dd>{item.location}</dd>
            </>
          )}
          {item.email && (
            <>
              <dt>Email</dt>
              <dd>{item.email}</dd>
            </>
          )}
          {item.heardFrom && (
            <>
              <dt>Heard from</dt>
              <dd>{item.heardFrom}</dd>
            </>
          )}
          {answers.map(([k, v]) => (
            <Fragment key={k}>
              <dt style={{ textTransform: 'capitalize' }}>{k}</dt>
              <dd style={{ whiteSpace: 'pre-wrap' }}>{v}</dd>
            </Fragment>
          ))}
          {/* the form's two tick boxes (appointments, Keva-owned module, see APPOINTMENTS.md) */}
          <ConsentRows item={item} />
        </dl>
        {!item.topic && !item.location && !item.heardFrom && answers.length === 0 && (
          <p className="muted" style={{ margin: 0 }}>
            The customer left only their contact details.
          </p>
        )}
      </div>

      {canManage ? (
        <>
          <div className="panel-section panel-actions">
            {item.status !== 'completed' && (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run({ status: 'completed' }, 'Marked handled')}>
                Mark handled
              </button>
            )}
            {item.status !== 'cancelled' && (
              <button type="button" className="btn" disabled={busy} onClick={() => run({ status: 'cancelled' }, 'Closed')}>
                Close
              </button>
            )}
            {item.status !== 'new' && (
              <button type="button" className="btn btn-ghost push" disabled={busy} onClick={() => run({ status: 'new' }, 'Moved back to New')}>
                Move back to New
              </button>
            )}
          </div>
          <div className="panel-section">
            <div className="field">
              <label htmlFor="enquiry-note">Staff note</label>
              <textarea
                id="enquiry-note"
                rows={3}
                {...fieldAttrs.note}
                value={note}
                placeholder="Visible to staff only"
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <div className="panel-actions">
              <button
                type="button"
                className={noteChanged ? 'btn btn-primary btn-sm push' : 'btn btn-sm push'}
                disabled={busy || !noteChanged}
                onClick={() => run({ note: note.trim() || null }, 'Note saved')}
              >
                Save note
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="panel-section">
          {item.note && <p style={{ margin: '0 0 6px' }}>Staff note: {item.note}</p>}
          <p className="muted" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>
            Only an owner or manager can mark an enquiry handled or closed.
          </p>
        </div>
      )}
    </aside>
  );
}

export default function Enquiries() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id');
  const [filterKey, setFilterKey] = useState(selectedId ? 'all' : 'new');
  const filter = FILTERS.find((f) => f.key === filterKey) ?? FILTERS[0]!;
  // WhatsApp / Website / Website chat, kept in the URL like the search (Keva, 26 Dec 2026).
  const sourceParam = params.get('source') ?? '';
  const source = SOURCES.includes(sourceParam) ? sourceParam : '';
  // Enquiries come from the website form (`appointments`) or the WhatsApp menu (`whatsapp_bot`).
  const { data: flags, error: flagsError } = useFeatureFlags();
  const featureOn = flags ? flags.some((f) => (APPOINTMENT_FLAGS as readonly string[]).includes(f.key) && f.enabled) : undefined;

  // The search lives in the URL as `q`, beside the open row's `id`, so a reload keeps both.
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
  const clearSearch = () => {
    setQ('');
    writeParam('q', null);
  };

  const { data: items = [], isLoading: loading, isPlaceholderData, error } = useAppointments({ status: filter.status, kind: KINDS, source, q: urlQ }, featureOn === true);
  // The count on the New tab (the same request as the tab itself when it is open).
  const { data: newItems } = useAppointments({ status: 'new', kind: KINDS, source }, featureOn === true);
  const newCount = newItems?.length ?? 0;
  const { role } = useAuth();
  const canManage = role === 'owner' || role === 'manager';

  const selected = useMemo(() => items.find((a) => a.id === selectedId) ?? null, [items, selectedId]);
  const select = (id: string | null) => writeParam('id', id);

  const head = (
    <div className="topbar">
      <h1>Enquiries</h1>
      {featureOn && (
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
              aria-label="Search enquiries"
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
          <label htmlFor="enq-source" className="sr-only">
            Source
          </label>
          <select id="enq-source" className="appt-source" value={source} onChange={(e) => writeParam('source', e.target.value || null)}>
            <option value="">All sources</option>
            {SOURCES.map((k) => (
              <option key={k} value={k}>
                {SOURCE_LABELS[k]}
              </option>
            ))}
          </select>
          <div className="filters" role="group" aria-label="Filter enquiries">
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
      )}
    </div>
  );

  if (featureOn === undefined) {
    return (
      <>
        {head}
        {flagsError ? <div className="err" role="alert">{String(flagsError)}</div> : <TableCardSkeleton headers={HEADERS} rows={6} />}
      </>
    );
  }
  if (!featureOn) {
    return (
      <>
        {head}
        <p className="muted">
          Enquiries are off for this store. Ask your developer to switch on &ldquo;Website bookings&rdquo; or &ldquo;WhatsApp
          menu and bookings&rdquo;.
        </p>
      </>
    );
  }

  const table = (
    <div className="card">
      <table className="fit-table" aria-busy={isPlaceholderData}>
        <thead>
          <tr>
            <th>Received</th>
            <th>Customer</th>
            <th className="col-fill">About</th>
            <th className="col-opt">Source</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr
              key={a.id}
              className={`row-link${a.id === selectedId ? ' is-selected' : ''}`}
              tabIndex={0}
              onClick={() => select(a.id === selectedId ? null : a.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  select(a.id === selectedId ? null : a.id);
                }
              }}
            >
              <td className="nowrap">
                <span className="cell-main">{day(a.createdAt)}</span>
                <span className="cell-sub">{time(a.createdAt)}</span>
              </td>
              <td>
                <span className="cell-main">{a.name || 'Customer'}</span>
                {a.phone && <span className="cell-sub">+{a.phone.replace(/\D/g, '')}</span>}
              </td>
              <td>
                <span className="cell-main">{a.topic || (KIND_LABELS[a.kind] ?? a.kind)}</span>
                {a.location && <span className="cell-sub">{a.location}</span>}
              </td>
              <td className="col-opt nowrap">{SOURCE_LABELS[a.source] ?? a.source}</td>
              <td>
                <span className={`badge ${STATUS_BADGE[a.status]}`}>{STATUS_LABELS[a.status]}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      {head}
      {error && <div className="err" role="alert">{String(error)}</div>}
      {loading ? (
        <TableCardSkeleton headers={HEADERS} rows={6} />
      ) : items.length === 0 && urlQ ? (
        !error && (
          <EmptyState
            card
            icon={SearchX}
            title="No enquiries match"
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
      ) : items.length === 0 && source ? (
        !error && (
          <EmptyState
            card
            icon={SearchX}
            title="No enquiries from this source"
            action={
              <button type="button" className="btn" onClick={() => writeParam('source', null)}>
                All sources
              </button>
            }
          >
            Nothing in “{filter.label}” from {SOURCE_LABELS[source]}.
          </EmptyState>
        )
      ) : items.length === 0 ? (
        !error && (
          <EmptyState card icon={MessageCircleQuestion} title={filterKey === 'new' ? 'No new enquiries' : 'No enquiries yet'}>
            Enquiries and call-back requests from the website and WhatsApp appear here.
          </EmptyState>
        )
      ) : selected ? (
        <div className="split">
          {table}
          {/* Keyed so a different row opens with its own note, not the last one's edits. */}
          <Detail key={selected.id} item={selected} canManage={canManage} onClose={() => select(null)} />
        </div>
      ) : (
        table
      )}
    </>
  );
}
