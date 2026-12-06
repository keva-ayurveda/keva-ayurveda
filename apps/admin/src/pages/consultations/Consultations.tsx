import { useEffect, useId, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarCheck, Phone, RefreshCw, Search, SearchX, StickyNote } from 'lucide-react';
import {
  CONSULTATION_SEARCH_MAX,
  CONSULTATION_STATUSES,
  CONSULTATION_STATUS_LABELS,
  ENQUIRY_TYPE_LABELS,
  STAFF_NOTE_MAX,
  consultationErrorMessage,
  useConsultations,
  useUpdateConsultation,
  type Consultation,
  type ConsultationStatus,
} from '../../lib/consultations-api';
import { useBellFeed } from '../../lib/queries';
import { onRowControl } from '../../lib/rows';
import { TableSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import Dialog from '../../components/inventory/Dialog';
// The shared Dialog takes its panel styles (.inv-dialog*) from the inventory stylesheet.
import '../inventory.css';
import './consultations.css';
import { useDebounced } from '../blog/useDebounced';

const PAGE_SIZE = 25;
const COLS = [
  'Received',
  'Reference',
  'Name',
  'Mobile',
  'Email',
  'Type',
  'Branch',
  'Preferred date',
  'Status',
  'Note',
];

const isStatus = (v: string | null): v is ConsultationStatus =>
  !!v && (CONSULTATION_STATUSES as string[]).includes(v);

const received = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

const fullTime = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

/** `YYYY-MM-DD` as a calendar day. Built from its parts so the time zone cannot move it a day. */
function preferredDay(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || !m || !d) return ymd;
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** `+919876543210` as `+91 98765 43210`; anything else is shown as stored. */
function phoneLabel(phone: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(phone);
  return m ? `+91 ${m[1]} ${m[2]}` : phone;
}

const dash = <span className="muted">—</span>;

function StatusSelect({
  id,
  item,
  onChange,
}: {
  id?: string;
  item: Consultation;
  onChange: (item: Consultation, status: ConsultationStatus) => void;
}) {
  return (
    <select
      id={id}
      className="consult-status"
      aria-label={id ? undefined : `Status of ${item.reference}`}
      value={item.status}
      onChange={(e) => onChange(item, e.target.value as ConsultationStatus)}
    >
      {CONSULTATION_STATUSES.map((s) => (
        <option key={s} value={s}>
          {CONSULTATION_STATUS_LABELS[s]}
        </option>
      ))}
    </select>
  );
}

/** Everything about one request, with its status and the staff note. */
function DetailDialog({
  item,
  onStatus,
  onSaved,
  onClose,
}: {
  item: Consultation;
  onStatus: (item: Consultation, status: ConsultationStatus) => void;
  onSaved: (item: Consultation) => void;
  onClose: () => void;
}) {
  const id = useId();
  const update = useUpdateConsultation();
  const [note, setNote] = useState(item.staffNote ?? '');
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const changed = note.trim() !== (item.staffNote ?? '');

  function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setSaved(false);
    update.mutate(
      { id: item.id, patch: { staffNote: note.trim() || null } },
      {
        onSuccess: (next) => {
          setNote(next.staffNote ?? '');
          setSaved(true);
          onSaved(next);
        },
        onError: (e2) => setErr(`The note was not saved. ${consultationErrorMessage(e2)}`),
      },
    );
  }

  return (
    <Dialog title={`Request ${item.reference}`} onClose={onClose} busy={update.isPending}>
      <form className="consult-dialog" onSubmit={save} noValidate>
        <dl className="consult-dl">
          <dt>Name</dt>
          <dd>{item.name}</dd>
          <dt>Mobile</dt>
          <dd>
            <a className="consult-link" href={`tel:${item.phone}`}>
              <Phone size={14} aria-hidden="true" />
              {phoneLabel(item.phone)}
            </a>
          </dd>
          <dt>Email</dt>
          <dd>
            {item.email ? (
              <a className="consult-link" href={`mailto:${item.email}`}>
                {item.email}
              </a>
            ) : (
              dash
            )}
          </dd>
          <dt>Type</dt>
          <dd>{ENQUIRY_TYPE_LABELS[item.enquiryType] ?? item.enquiryType}</dd>
          <dt>Branch</dt>
          <dd>{item.branch}</dd>
          <dt>Preferred date</dt>
          <dd>{preferredDay(item.preferredDate)}</dd>
          <dt>Received</dt>
          <dd>{fullTime(item.createdAt)}</dd>
          <dt>Source</dt>
          <dd>
            {item.source === 'chatbot' ? 'Website chat' : item.source}
            {item.pagePath && <span className="muted"> · on {item.pagePath}</span>}
          </dd>
          <dt>Handled by</dt>
          <dd>
            {item.handledAt ? (
              <>
                {item.handledByName ?? 'A staff member'}
                <span className="muted"> · {fullTime(item.handledAt)}</span>
              </>
            ) : (
              <span className="muted">Not handled yet</span>
            )}
          </dd>
        </dl>

        <div className="field">
          <label htmlFor={`${id}-status`}>Status</label>
          <StatusSelect id={`${id}-status`} item={item} onChange={onStatus} />
        </div>

        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}
        <div className="field">
          <label htmlFor={`${id}-note`}>Staff note</label>
          <textarea
            id={`${id}-note`}
            rows={4}
            maxLength={STAFF_NOTE_MAX}
            value={note}
            aria-describedby={`${id}-note-foot`}
            placeholder="For example: called, asked to ring back after 5 pm"
            onChange={(e) => {
              setNote(e.target.value);
              setSaved(false);
            }}
          />
          <div className="consult-note-foot" id={`${id}-note-foot`}>
            <span>Only staff see this. Do not record medical details here.</span>
            <span className="tabular">
              {note.length} / {STAFF_NOTE_MAX}
            </span>
          </div>
          <span role="status" className="consult-note-foot">
            {saved && !changed && <span className="consult-saved">Note saved.</span>}
          </span>
        </div>

        <div className="inv-dialog-actions">
          <button type="button" className="btn" disabled={update.isPending} onClick={onClose}>
            Close
          </button>
          <button type="submit" className="btn btn-primary" disabled={!changed || update.isPending}>
            {update.isPending ? 'Saving…' : 'Save note'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export default function Consultations() {
  const [params, setParams] = useSearchParams();

  // The view lives in the URL, so a reload or a notification link lands on the same list.
  const statusParam = params.get('status');
  const status: ConsultationStatus | '' = isStatus(statusParam) ? statusParam : '';
  const urlQ = (params.get('q') ?? '').slice(0, CONSULTATION_SEARCH_MAX);
  const page = Math.max(1, Math.floor(Number(params.get('page'))) || 1);

  const patchParams = (next: { status?: string; q?: string; page?: number }, replace = false) => {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        const set = (k: string, v: string) => (v ? p.set(k, v) : p.delete(k));
        if (next.status !== undefined) set('status', next.status);
        if (next.q !== undefined) set('q', next.q);
        if (next.page !== undefined) set('page', next.page > 1 ? String(next.page) : '');
        return p;
      },
      { replace },
    );
  };

  // The box holds what is being typed; the URL (and so the request) follows once typing pauses.
  const [q, setQ] = useState(urlQ);
  const typed = useDebounced(q.trim(), 300);
  const urlQRef = useRef(urlQ);
  urlQRef.current = urlQ;
  useEffect(() => {
    if (typed !== urlQRef.current) patchParams({ q: typed, page: 1 }, true);
    // Only a settled search writes to the URL; `patchParams` and the ref are read as they are then.
  }, [typed]);
  // The URL changed from outside the box (back button, a link to this page): show that search.
  useEffect(() => {
    if (urlQ !== typed) setQ(urlQ);
  }, [urlQ]);

  const { data, isLoading, isFetching, isPlaceholderData, error, refetch, dataUpdatedAt } = useConsultations({
    status,
    q: urlQ,
    page,
    pageSize: PAGE_SIZE,
  });
  const update = useUpdateConsultation();

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const counts = data?.counts;
  const allCount = counts ? CONSULTATION_STATUSES.reduce((n, s) => n + (counts[s] ?? 0), 0) : null;
  const pageCount = Math.max(1, Math.ceil(total / (data?.pageSize || PAGE_SIZE)));

  // The last page can empty out (requests moved to another status): step back to one that exists.
  const lastPage = data && !isPlaceholderData ? pageCount : null;
  useEffect(() => {
    if (lastPage !== null && page > lastPage) patchParams({ page: lastPage }, true);
  }, [lastPage, page]);

  // The bell already polls the activity feed. When it shows a newer unread request, fetch the list
  // now instead of waiting for this page's own timer.
  const bell = useBellFeed().data;
  const newestRequest =
    bell?.items
      .filter((n) => n.type === 'consultation_requested' && !n.read)
      .reduce((max, n) => (n.at > max ? n.at : max), '') ?? '';
  const seenRequest = useRef<string | null>(null);
  useEffect(() => {
    if (!bell) return;
    const first = seenRequest.current === null;
    const newer = newestRequest > (seenRequest.current ?? '');
    if (newer || first) seenRequest.current = newestRequest;
    if (newer && !first) void refetch();
  }, [bell, newestRequest, refetch]);

  const [actionErr, setActionErr] = useState('');
  // The open request. Kept as a copy too, so the panel stays open if a poll moves the row off this page.
  const [open, setOpen] = useState<Consultation | null>(null);
  const openItem = open ? (items.find((c) => c.id === open.id) ?? open) : null;

  function changeStatus(item: Consultation, next: ConsultationStatus) {
    if (next === item.status) return;
    setActionErr('');
    update.mutate(
      { id: item.id, patch: { status: next } },
      {
        onSuccess: (saved) => setOpen((cur) => (cur?.id === saved.id ? saved : cur)),
        onError: (e) =>
          setActionErr(
            `${item.reference} is still “${CONSULTATION_STATUS_LABELS[item.status]}”. ${consultationErrorMessage(e)}`,
          ),
      },
    );
  }

  const tabs: { key: ConsultationStatus | ''; label: string; count: number | null }[] = [
    { key: '', label: 'All', count: allCount },
    ...CONSULTATION_STATUSES.map((s) => ({
      key: s,
      label: CONSULTATION_STATUS_LABELS[s],
      count: counts ? (counts[s] ?? 0) : null,
    })),
  ];
  const currentTab = tabs.find((t) => t.key === status) ?? tabs[0]!;
  const clearSearch = () => {
    setQ('');
    patchParams({ q: '', page: 1 });
  };

  return (
    <div className="consult">
      <div className="topbar">
        <h1>
          Consultations
          {allCount !== null && allCount > 0 && !urlQ && <span className="topbar-count"> {allCount}</span>}
        </h1>
        <div className="topbar-actions">
          {dataUpdatedAt > 0 && (
            <span className="consult-updated">
              Updated{' '}
              {new Date(dataUpdatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
            </span>
          )}
          <button type="button" className="btn" disabled={isFetching} onClick={() => void refetch()}>
            <RefreshCw size={15} aria-hidden="true" className={isFetching ? 'consult-spin' : undefined} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="err" role="alert">
          <span>
            {data ? 'The list could not be refreshed.' : 'Consultation requests could not be loaded.'}{' '}
            {consultationErrorMessage(error)}
          </span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
      {actionErr && (
        <div className="err" role="alert">
          <span>{actionErr}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => setActionErr('')}>
            Dismiss
          </button>
        </div>
      )}

      <div className="card">
        <div className="card-toolbar">
          <div className="filters" role="group" aria-label="Filter by status">
            {tabs.map((t) => (
              <button
                key={t.key || 'all'}
                type="button"
                className={`btn ${status === t.key ? 'btn-primary' : 'btn-ghost'}`}
                aria-pressed={status === t.key}
                onClick={() => patchParams({ status: t.key, page: 1 })}
              >
                {t.label}
                {t.count !== null && (
                  <span className="consult-count">
                    <span className="sr-only">, </span>
                    {t.count}
                    <span className="sr-only"> request{t.count === 1 ? '' : 's'}</span>
                  </span>
                )}
              </button>
            ))}
          </div>
          <label className="search-field">
            <Search size={15} aria-hidden="true" />
            <input
              className="input"
              type="search"
              aria-label="Search consultation requests"
              placeholder="Search by mobile number, name or reference"
              maxLength={CONSULTATION_SEARCH_MAX}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </label>
        </div>

        {isLoading ? (
          <div className="table-scroll">
            <table className="consult-table" aria-busy="true" aria-label="Loading consultation requests">
              <thead>
                <tr>
                  {COLS.map((c) => (
                    <th key={c} className={c === 'Name' ? 'consult-name' : undefined}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <TableSkeleton cols={COLS.length} rows={7} />
            </table>
          </div>
        ) : !data ? null : items.length === 0 ? (
          urlQ ? (
            <EmptyState
              icon={SearchX}
              title="No requests match"
              action={
                <button type="button" className="btn" onClick={clearSearch}>
                  Clear search
                </button>
              }
            >
              Nothing in “{currentTab.label}” matches “{urlQ}”. Try a mobile number, a name or a reference.
            </EmptyState>
          ) : status ? (
            <EmptyState icon={CalendarCheck} title={`No requests in “${currentTab.label}”`}>
              Requests show up here as soon as one has this status.
            </EmptyState>
          ) : (
            <EmptyState icon={CalendarCheck} title="No consultation requests yet">
              Requests sent from the website chat appear here, newest first.
            </EmptyState>
          )
        ) : (
          <div className="table-scroll">
            <table className="consult-table" aria-busy={isPlaceholderData}>
              <thead>
                <tr>
                  {COLS.map((c) => (
                    <th key={c} scope="col" className={c === 'Name' ? 'consult-name' : undefined}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((c) => (
                  <tr
                    key={c.id}
                    className="row-link"
                    onClick={(e) => {
                      if (!onRowControl(e)) setOpen(c);
                    }}
                  >
                    <td className="tabular" title={fullTime(c.createdAt)}>
                      {received(c.createdAt)}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="consult-ref"
                        aria-label={`Open request ${c.reference}`}
                        onClick={() => setOpen(c)}
                      >
                        {c.reference}
                      </button>
                    </td>
                    <td className="consult-name">{c.name}</td>
                    <td>
                      <a className="consult-link" href={`tel:${c.phone}`} aria-label={`Call ${phoneLabel(c.phone)}`}>
                        <Phone size={14} aria-hidden="true" />
                        {phoneLabel(c.phone)}
                      </a>
                    </td>
                    <td>{c.email ?? dash}</td>
                    <td>{ENQUIRY_TYPE_LABELS[c.enquiryType] ?? c.enquiryType}</td>
                    <td>{c.branch}</td>
                    <td className="tabular">{preferredDay(c.preferredDate)}</td>
                    <td>
                      <StatusSelect item={c} onChange={changeStatus} />
                    </td>
                    <td>
                      {c.staffNote ? (
                        <span className="consult-note-ico" title="Has a staff note">
                          <StickyNote size={16} aria-hidden="true" />
                          <span className="sr-only">Has a staff note</span>
                        </span>
                      ) : (
                        <span className="sr-only">No note</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data && items.length > 0 && (
          <div className="table-foot consult-pager">
            <span aria-live="polite">
              Page {Math.min(page, pageCount)} of {pageCount} · {total} request{total === 1 ? '' : 's'}
            </span>
            {pageCount > 1 && (
              <div className="consult-pager-btns">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={page <= 1 || isPlaceholderData}
                  onClick={() => patchParams({ page: page - 1 })}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={page >= pageCount || isPlaceholderData}
                  onClick={() => patchParams({ page: page + 1 })}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {openItem && (
        <DetailDialog
          key={openItem.id}
          item={openItem}
          onStatus={changeStatus}
          onSaved={(saved) => setOpen(saved)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
