import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { BellDot, Inbox, Mail, PhoneCall, Search, SearchX, Store, X, type LucideIcon } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { PhoneIcon, WhatsAppIcon } from '../../components/ContactIcons';
import { useFeatureFlags } from '../../lib/queries';
import { useAuth } from '../../lib/auth';
import { fieldAttrs } from '../../lib/field-attrs';
import { TableCardSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import { useDebounced } from '../blog/useDebounced';
import { keepMeridiem } from '../../components/inventory/format';
import {
  useFranchiseApplications,
  useUpdateFranchiseApplication,
  type FranchiseApplication,
  type FranchiseStatus,
  type FranchiseUpdate,
} from './api';

/**
 * Franchise enquiries (client module, see FRANCHISE.md): the applications sent from the website's franchise
 * application form, with every answer. Everyone who can see Appointments can read them; owners and managers
 * mark them contacted or closed and keep a staff note. Laid out like the Appointments page.
 */

const FILTERS: { label: string; key: string; status?: string; icon: LucideIcon }[] = [
  // Nobody has acted on these yet: where the page opens.
  { label: 'New', key: 'new', status: 'new', icon: BellDot },
  { label: 'Contacted', key: 'contacted', status: 'contacted', icon: PhoneCall },
  { label: 'All', key: 'all', icon: Inbox },
];

const STATUS_LABELS: Record<FranchiseStatus, string> = { new: 'New', contacted: 'Contacted', closed: 'Closed' };
/** The shared badge palette: amber = waiting on us, green = in hand, grey = closed. */
const STATUS_BADGE: Record<FranchiseStatus, string> = { new: 'draft', contacted: 'active', closed: 'archived' };

/** The form's business questions, in its order, as staff read them. */
const QUESTIONS: [key: string, label: string][] = [
  ['heardFrom', 'How did you hear about Keva Ayurveda Franchise?'],
  ['businessBackground', 'Do you have any business background?'],
  ['turnover', 'Turnover of your existing business'],
  ['investmentCapacity', 'Investment capacity over 6 months'],
  ['reason', 'Why do you want to invest in an Ayurveda franchise?'],
  ['dedicatedPerson', 'Can you assign a dedicated person for the franchise?'],
];

const HEADERS = ['Received', 'Applicant', 'Location', 'Occupation', 'Status'];
const SEARCH_MAX = 80;

const dateTime = (iso: string) =>
  keepMeridiem(new Date(iso).toLocaleString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  }));
const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
const time = (iso: string) => keepMeridiem(new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }));
const birthDate = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

const place = (a: FranchiseApplication) => [a.city, a.state, /^india$/i.test(a.country.trim()) ? null : a.country].filter(Boolean).join(', ');

function Detail({ item, canManage, onClose }: { item: FranchiseApplication; canManage: boolean; onClose: () => void }) {
  const update = useUpdateFranchiseApplication();
  const [note, setNote] = useState(item.note ?? '');
  /** The note differs from the saved one: Save note turns solid (spaces at the ends are not a change). */
  const noteChanged = note.trim() !== (item.note ?? '').trim();
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const busy = update.isPending;

  async function run(patch: FranchiseUpdate, done: string) {
    setErr('');
    setOk('');
    try {
      await update.mutateAsync({ id: item.id, patch });
      setOk(done);
    } catch (e) {
      setErr(String(e));
    }
  }

  const answered = QUESTIONS.filter(([key]) => item.answers?.[key]);

  return (
    <aside className="card split-panel" aria-label={`Franchise application: ${item.name}`}>
      <div className="panel-head">
        <div className="panel-head-text">
          <h2 className="panel-title">
            <span className="panel-title-text" title={item.name}>
              {item.name}
            </span>
            <span className={`badge ${STATUS_BADGE[item.status]}`}>{STATUS_LABELS[item.status]}</span>
          </h2>
          <p className="panel-meta">Franchise application · received {dateTime(item.createdAt)}</p>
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
        <a className="btn btn-sm" href={`https://wa.me/${item.phone}`} target="_blank" rel="noopener noreferrer">
          <WhatsAppIcon size={15} />+{item.phone}
        </a>
        <a className="btn btn-sm" href={`tel:+${item.phone}`}>
          <PhoneIcon size={15} />
          Call
        </a>
        <a className="btn btn-sm" href={`mailto:${item.email}`} title={item.email}>
          <Mail size={14} aria-hidden="true" />
          Email
        </a>
      </div>

      <div className="panel-section">
        <h3 className="panel-label">Applicant</h3>
        <dl className="kv">
          <dt>Date of birth</dt>
          <dd>{birthDate(item.dateOfBirth)}</dd>
          <dt>Education</dt>
          <dd>{item.education}</dd>
          <dt>Occupation</dt>
          <dd>{item.occupation}</dd>
          <dt>Email</dt>
          <dd>
            <a href={`mailto:${item.email}`}>{item.email}</a>
          </dd>
          <dt>Address</dt>
          <dd>
            {item.addressLine1}
            {item.addressLine2 && (
              <>
                <br />
                {item.addressLine2}
              </>
            )}
            <br />
            {item.city}, {item.state} {item.pinCode}
            <br />
            {item.country}
          </dd>
        </dl>
      </div>

      <div className="panel-section">
        <h3 className="panel-label">Business</h3>
        {answered.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            The applicant left the business questions blank.
          </p>
        ) : (
          <dl className="kv">
            {answered.map(([key, label]) => (
              <Fragment key={key}>
                <dt>{label}</dt>
                <dd style={{ whiteSpace: 'pre-wrap' }}>{item.answers![key]}</dd>
              </Fragment>
            ))}
          </dl>
        )}
      </div>

      {canManage ? (
        <>
          <div className="panel-section panel-actions">
            {item.status !== 'contacted' && (
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run({ status: 'contacted' }, 'Marked contacted')}>
                Mark contacted
              </button>
            )}
            {item.status !== 'closed' && (
              <button type="button" className="btn" disabled={busy} onClick={() => run({ status: 'closed' }, 'Closed')}>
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
              <label htmlFor="franchise-note">Staff note</label>
              <textarea
                id="franchise-note"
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
            Only an owner or manager can mark an application contacted or closed.
          </p>
        </div>
      )}
    </aside>
  );
}

export default function FranchiseEnquiries() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('id');
  const [filterKey, setFilterKey] = useState(selectedId ? 'all' : 'new');
  const filter = FILTERS.find((f) => f.key === filterKey) ?? FILTERS[0]!;
  // The form saves only while website bookings (`appointments`) are on.
  const { data: flags, error: flagsError } = useFeatureFlags();
  const featureOn = flags ? flags.some((f) => f.key === 'appointments' && f.enabled) : undefined;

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

  const { data: items = [], isLoading: loading, isPlaceholderData, error } = useFranchiseApplications({ status: filter.status, q: urlQ }, featureOn !== undefined);
  // The count on the New tab (the same request as the tab itself when it is open).
  const { data: newItems } = useFranchiseApplications({ status: 'new' }, featureOn !== undefined);
  const newCount = newItems?.length ?? 0;
  const { role } = useAuth();
  const canManage = role === 'owner' || role === 'manager';

  const selected = useMemo(() => items.find((a) => a.id === selectedId) ?? null, [items, selectedId]);
  const select = (id: string | null) => writeParam('id', id);

  const table = (
    <div className="card">
      <table className="fit-table" aria-busy={isPlaceholderData}>
        <thead>
          <tr>
            <th>Received</th>
            <th className="col-fill">Applicant</th>
            <th>Location</th>
            <th className="col-opt">Occupation</th>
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
                <span className="cell-main">{a.name}</span>
                <span className="cell-sub">+{a.phone}</span>
              </td>
              <td>{place(a)}</td>
              <td className="col-opt muted">{a.occupation}</td>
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
      <div className="topbar">
        <h1>Franchise enquiries</h1>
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
              aria-label="Search franchise enquiries"
              placeholder="Search by mobile number, name or city"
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
          <div className="filters" role="group" aria-label="Filter franchise enquiries">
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
      </div>
      {flagsError && <div className="err" role="alert">{String(flagsError)}</div>}
      {featureOn === false && (
        <p className="muted">
          The website is not taking applications right now: &ldquo;Website bookings&rdquo; is off, so the form sends applicants
          to WhatsApp. Applications already received are listed below.
        </p>
      )}
      {error && <div className="err" role="alert">{String(error)}</div>}
      {loading || featureOn === undefined ? (
        <TableCardSkeleton headers={HEADERS} rows={6} />
      ) : items.length === 0 && urlQ ? (
        !error && (
          <EmptyState
            card
            icon={SearchX}
            title="No applications match"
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
            Nothing in “{filter.label}” matches “{urlQ}”. Try a mobile number, a name or a city.
          </EmptyState>
        )
      ) : items.length === 0 ? (
        !error && (
          <EmptyState card icon={Store} title={filterKey === 'new' ? 'No new applications' : 'No applications here'}>
            Applications sent from the website&rsquo;s franchise application form appear here.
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
