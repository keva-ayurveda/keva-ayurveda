import { useId, useRef, useState } from 'react';
import { Search, SearchX, ListChecks } from 'lucide-react';
import { fetchYogaRunCheckins, useYogaRuns, yogaError, type YogaRun, type YogaRunCheckins } from '../../lib/yoga-api';
import { useAuth } from '../../lib/auth';
import { TableCardSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import { useDebounced } from '../blog/useDebounced';
import { Dialog } from './YogaDialogs';
import { customerLabel, dateOnly } from './YogaEnrolments';
import YogaTabs from './YogaTabs';

const HEADERS = ['Customer', 'Level', 'Started', 'Status', 'Days completed'];

export default function YogaChallenge() {
  const { role } = useAuth();
  // yoga.health is held by owners and managers, the same people as yoga.manage. The API decides.
  const canHealth = role === 'owner' || role === 'manager';
  const [q, setQ] = useState('');
  const dq = useDebounced(q.trim(), 300);
  const { data, isLoading, isPlaceholderData, error, refetch } = useYogaRuns(dq);
  // The answers live only in this state: set by the click, cleared on close. Never in a query cache.
  const [viewing, setViewing] = useState<ViewState | null>(null);
  const token = useRef(0);

  /** One click, one audited request (also under StrictMode: this is an event handler, not an effect). */
  function openAnswers(run: YogaRun) {
    const mine = ++token.current;
    setViewing({ run, status: 'loading' });
    fetchYogaRunCheckins(run.id).then(
      (data) => {
        if (token.current === mine) setViewing({ run, status: 'ready', data });
      },
      (e: unknown) => {
        if (token.current === mine) setViewing({ run, status: 'error', message: yogaError(e).message });
      },
    );
  }
  function closeAnswers() {
    token.current++;
    setViewing(null);
  }
  const uid = useId();
  const items = data ?? [];

  return (
    <>
      <div className="topbar">
        <h1>
          Yoga
          {!isLoading && items.length > 0 && (
            <span className="topbar-count">
              {items.length} {items.length === 1 ? 'participant' : 'participants'}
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
          <label htmlFor={`${uid}-q`} style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>
            Search by name, email or mobile number
          </label>
          <input
            id={`${uid}-q`}
            className="input"
            type="text"
            inputMode="search"
            autoComplete="off"
            maxLength={100}
            placeholder="Name, email or mobile number"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      </div>
      {error && (
        <div className="err" role="alert">
          <span>Participants could not be loaded. {yogaError(error).message}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
      {isLoading ? (
        <TableCardSkeleton headers={HEADERS} rows={6} />
      ) : items.length === 0 ? (
        !error && (
          <EmptyState card icon={dq ? SearchX : ListChecks} title={dq ? 'No participants match' : 'No participants yet'}>
            {dq ? 'Try a different name, email or number.' : 'People who start the free challenge appear here.'}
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
                {canHealth && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b>{customerLabel(r.customer)}</b>
                    <div className="muted">{[r.customer.email, r.customer.phone].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td>{r.level}</td>
                  <td>{dateOnly(r.startedOn)}</td>
                  <td>
                    <span className={`badge ${r.endedAt ? 'archived' : 'active'}`}>{r.endedAt ? 'Finished' : 'Running'}</span>
                  </td>
                  <td>{r.completedDays}</td>
                  {canHealth && (
                    <td>
                      <div className="row-actions">
                        <button type="button" className="btn btn-sm" onClick={() => openAnswers(r)}>
                          View answers
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {viewing && canHealth && <AnswersDialog view={viewing} onClose={closeAnswers} />}
    </>
  );
}

type ViewState =
  | { run: YogaRun; status: 'loading' }
  | { run: YogaRun; status: 'error'; message: string }
  | { run: YogaRun; status: 'ready'; data: YogaRunCheckins };

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return 'Not given';
  if (Array.isArray(v)) return v.map(show).join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

function AnswersDialog({ view, onClose }: { view: ViewState; onClose: () => void }) {
  const run = view.run;
  const data = view.status === 'ready' ? view.data : null;
  const quiz = data?.run.quizAnswers;
  const quizRows =
    quiz && typeof quiz === 'object' && !Array.isArray(quiz) ? Object.entries(quiz as Record<string, unknown>) : null;

  return (
    <Dialog title={`Health answers: ${customerLabel(run.customer)}`} onClose={onClose} wide>
      <p className="yoga-note" role="note">
        Viewing health answers is recorded in the audit log, with your name and the time. Close this window when you are done.
      </p>
      {view.status === 'loading' && <p className="muted">Loading…</p>}
      {view.status === 'error' && (
        <div className="err" role="alert">
          {view.message} Close this window and open it again to retry.
        </div>
      )}
      {data && (
        <>
          <h4>Starting quiz</h4>
          {quizRows && quizRows.length > 0 ? (
            <dl className="yoga-dl">
              {quizRows.map(([k, v]) => (
                <div key={k} style={{ display: 'contents' }}>
                  <dt>{k.replace(/_/g, ' ')}</dt>
                  <dd>{show(v)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="muted">{quiz ? show(quiz) : 'No quiz answers.'}</p>
          )}
          <h4>Daily check-ins</h4>
          {data.checkins.length === 0 ? (
            <p className="muted">No check-ins yet.</p>
          ) : (
            <div className="table-scroll yoga-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Mood</th>
                    <th>Energy</th>
                    <th>Water (glasses)</th>
                    <th>Sleep (hours)</th>
                    <th>Diet note</th>
                  </tr>
                </thead>
                <tbody>
                  {data.checkins.map((c) => (
                    <tr key={c.dayNumber}>
                      <td>{c.dayNumber}</td>
                      <td>{show(c.mood)}</td>
                      <td>{show(c.energy)}</td>
                      <td>{show(c.waterGlasses)}</td>
                      <td>{show(c.sleepHours)}</td>
                      <td style={{ whiteSpace: 'normal' }}>{show(c.dietNote)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <div className="inv-dialog-actions">
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  );
}
