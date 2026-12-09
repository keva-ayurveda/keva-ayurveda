import { useEffect, useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Plus, Trash } from 'lucide-react';
import {
  paiseToRupees,
  rupeesToPaise,
  useCreateYogaCourse,
  useSaveYogaLessons,
  useSaveYogaPrices,
  useUpdateYogaCourse,
  useYogaCategories,
  useYogaCourse,
  type CourseRowOnly,
  yogaError,
  type CourseInput,
  type CourseStatus,
  type LessonStatus,
  type YogaLesson,
  type YogaPriceOption,
  type YogaCourseDetail,
} from '../../lib/yoga-api';
import { useAuth } from '../../lib/auth';
import BackLink from '../../components/BackLink';
import { BlockSkeleton } from '../../components/Skeleton';
import { ConfirmDialog } from './YogaDialogs';
import { COURSE_STATUS_LABEL } from './YogaCourses';
import './yoga.css';

const STATUSES: CourseStatus[] = ['hidden', 'coming_soon', 'live'];
const LESSON_STATUS_LABEL: Record<LessonStatus, string> = { ready: 'Ready', coming_soon: 'Coming soon' };

const DIGITS = /^\d+$/;

/** Keyed on the course id, so state is never shared between two courses. */
export default function YogaCourseForm() {
  const { id } = useParams();
  return <CourseScreen key={id ?? 'new'} id={id} />;
}

function CourseScreen({ id }: { id: string | undefined }) {
  const { role } = useAuth();
  const canManage = role === 'owner' || role === 'manager';
  const { data: course, error, dataUpdatedAt, refetch } = useYogaCourse(id);
  // The forms are seeded only from data fetched during this visit, never from a cached copy.
  const [mountedAt] = useState(() => Date.now());
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (course && dataUpdatedAt >= mountedAt) setReady(true);
  }, [course, dataUpdatedAt, mountedAt]);

  if (role === null) return null; // wait for the role: no flash of the wrong state
  if (id && !ready) {
    return (
      <>
        <Header title="Edit course" />
        {error ? (
          <div className="err" role="alert">
            <span>{yogaError(error).message}</span>
            <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
              Try again
            </button>
          </div>
        ) : (
          <BlockSkeleton lines={8} />
        )}
      </>
    );
  }
  if (!id && !canManage) {
    return (
      <>
        <Header title="New course" />
        <p className="muted">Only owners and managers can add courses.</p>
      </>
    );
  }
  return (
    <>
      <Header title={course ? course.title : 'New course'} />
      {!canManage && <p className="yoga-note">You can view this course. Owners and managers can change it.</p>}
      <DetailsCard course={course ?? null} canManage={canManage} />
      {course && <LessonsCard course={course} canManage={canManage} />}
      {course && <PricesCard course={course} canManage={canManage} />}
      {!course && <p className="yoga-note">Save the details first. Lessons and prices are added after that.</p>}
    </>
  );
}

/**
 * A card's form state, kept in step with the server. Not edited: it follows the server. Edited
 * (dirty): it is left alone and `stale` says the server copy moved on underneath it.
 */
function useCardState<T>(server: T) {
  const serverKey = JSON.stringify(server);
  const [value, setValue] = useState<T>(server);
  const [baseKey, setBaseKey] = useState(serverKey);
  const [stale, setStale] = useState(false);
  const dirty = JSON.stringify(value) !== baseKey;
  useEffect(() => {
    if (serverKey === baseKey) return setStale(false);
    if (!dirty) {
      setValue(JSON.parse(serverKey) as T);
      setBaseKey(serverKey);
      setStale(false);
    } else setStale(true);
    // Reacts to the server copy changing only; edits do not re-run it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverKey]);
  const reseed = (v: T) => {
    setValue(v);
    setBaseKey(JSON.stringify(v));
    setStale(false);
  };
  return { value, setValue, dirty, stale, reseed, reload: () => reseed(JSON.parse(serverKey) as T) };
}

function StaleNotice({ onReload }: { onReload: () => void }) {
  return (
    <div className="err" role="alert">
      <span>This course was changed by someone else. Reload to see the latest before saving.</span>
      <button type="button" className="btn btn-sm err-action" onClick={onReload}>
        Reload
      </button>
    </div>
  );
}

function OverwriteConfirm({ what, busy, onConfirm, onClose }: { what: string; busy: boolean; onConfirm: () => void; onClose: () => void }) {
  return (
    <ConfirmDialog title="Save over someone else's changes?" confirmLabel={`Save ${what}`} busy={busy} onConfirm={onConfirm} onClose={onClose}>
      Someone else changed this course after you opened it. Saving now replaces their {what} with what is on your screen.
    </ConfirmDialog>
  );
}

function Header({ title }: { title: string }) {
  return (
    <div className="topbar">
      <div className="topbar-title">
        <BackLink to="/yoga" label="Yoga courses" />
        <h1>{title}</h1>
      </div>
    </div>
  );
}

function Msg({ err, ok }: { err: string; ok: string }) {
  return (
    <>
      {err && (
        <div className="err" role="alert">
          {err}
        </div>
      )}
      {ok && !err && (
        <div className="ok" role="status">
          {ok}
        </div>
      )}
    </>
  );
}

// ---------- details ----------

function detailsInit(course: CourseRowOnly | YogaCourseDetail | null) {
  return {
    slug: course?.slug ?? '',
    title: course?.title ?? '',
    subtitle: course?.subtitle ?? '',
    description: course?.description ?? '',
    keywords: course?.keywords ?? '',
    lengthDays: course?.lengthDays ? String(course.lengthDays) : '',
    categoryId: course?.categoryId ?? '',
    status: (course?.status ?? 'hidden') as CourseStatus,
    position: String(course?.position ?? 0),
  };
}

function DetailsCard({ course, canManage }: { course: YogaCourseDetail | null; canManage: boolean }) {
  const uid = useId();
  const navigate = useNavigate();
  const { data: categories = [] } = useYogaCategories();
  const create = useCreateYogaCourse();
  const update = useUpdateYogaCourse();
  const card = useCardState(detailsInit(course));
  const f = card.value;
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState('');
  const [slugErr, setSlugErr] = useState('');
  const [ok, setOk] = useState('');
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => card.setValue((p) => ({ ...p, [k]: v }));
  const locked = course?.status === 'live';
  const busy = create.isPending || update.isPending;

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (card.stale) setConfirming(true);
    else void run();
  }

  async function run() {
    setConfirming(false);
    setErr('');
    setSlugErr('');
    setOk('');
    const lenText = f.lengthDays.trim();
    const length = lenText === '' ? null : Number(lenText);
    const position = Number(f.position.trim());
    if (lenText !== '' && (!DIGITS.test(lenText) || !length || length < 1)) return setErr('Length must be a whole number of days, at least 1.');
    if (!DIGITS.test(f.position.trim())) return setErr('Order must be a whole number, 0 or more.');
    const input: CourseInput = {
      slug: f.slug.trim(),
      title: f.title.trim(),
      categoryId: f.categoryId,
      subtitle: f.subtitle.trim() || null,
      description: f.description.trim() || null,
      keywords: f.keywords.trim() || null,
      lengthDays: length,
      status: f.status,
      position,
    };
    try {
      if (course) {
        const saved = await update.mutateAsync({ id: course.id, input });
        card.reseed(detailsInit(saved));
        setOk('Details saved.');
      } else {
        const created = await create.mutateAsync(input);
        navigate(`/yoga/courses/${created.id}`, { replace: true });
      }
    } catch (e2) {
      const y = yogaError(e2);
      if (y.code === 'slug_locked' || y.code === 'slug_taken') setSlugErr(y.message);
      else setErr(y.message);
    }
  }

  return (
    <form className="card card-body yoga-section" onSubmit={save} aria-labelledby={`${uid}-h`}>
      <div className="card-head">
        <h3 id={`${uid}-h`}>Details</h3>
      </div>
      {course && card.stale && <StaleNotice onReload={card.reload} />}
      <Msg err={err} ok={ok} />
      <fieldset disabled={!canManage || busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
        <div className="yoga-grid">
          <div className="field">
            <label htmlFor={`${uid}-title`}>Title</label>
            <input id={`${uid}-title`} className="input" required maxLength={160} value={f.title} onChange={(e) => set('title', e.target.value)} />
          </div>
          <div className="field" data-error={slugErr ? '' : undefined}>
            <label htmlFor={`${uid}-slug`}>Slug (web address)</label>
            <input
              id={`${uid}-slug`}
              className="input"
              required
              minLength={2}
              maxLength={80}
              pattern="[a-z0-9]+(-[a-z0-9]+)*"
              value={f.slug}
              aria-invalid={slugErr ? true : undefined}
              aria-describedby={`${uid}-slug-h`}
              onChange={(e) => set('slug', e.target.value)}
            />
            <span id={`${uid}-slug-h`} className={slugErr ? 'yoga-cell-err' : 'field-hint'} role={slugErr ? 'alert' : undefined}>
              {slugErr ||
                (locked
                  ? 'The course is live, so the slug cannot change. Set it to hidden or coming soon to change it.'
                  : 'Lowercase letters, digits and hyphens.')}
            </span>
          </div>
          <div className="field">
            <label htmlFor={`${uid}-cat`}>Category</label>
            <select id={`${uid}-cat`} required value={f.categoryId} onChange={(e) => set('categoryId', e.target.value)}>
              <option value="">Choose a category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${uid}-status`}>Status</label>
            <select id={`${uid}-status`} value={f.status} onChange={(e) => set('status', e.target.value as CourseStatus)}>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {COURSE_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${uid}-len`}>Length in days (optional)</label>
            <input id={`${uid}-len`} className="input" inputMode="numeric" value={f.lengthDays} onChange={(e) => set('lengthDays', e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor={`${uid}-pos`}>Order in lists</label>
            <input id={`${uid}-pos`} className="input" inputMode="numeric" value={f.position} onChange={(e) => set('position', e.target.value)} />
          </div>
        </div>
        <div className="field">
          <label htmlFor={`${uid}-sub`}>Subtitle</label>
          <input id={`${uid}-sub`} className="input" maxLength={300} value={f.subtitle} onChange={(e) => set('subtitle', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${uid}-desc`}>Description</label>
          <textarea id={`${uid}-desc`} rows={6} maxLength={10000} value={f.description} onChange={(e) => set('description', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor={`${uid}-kw`}>Search keywords</label>
          <input id={`${uid}-kw`} className="input" maxLength={500} value={f.keywords} onChange={(e) => set('keywords', e.target.value)} />
        </div>
      </fieldset>
      {canManage && (
        <button className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : course ? 'Save details' : 'Create course'}
        </button>
      )}
      {confirming && <OverwriteConfirm what="details" busy={busy} onConfirm={() => void run()} onClose={() => setConfirming(false)} />}
    </form>
  );
}

// ---------- lessons ----------

interface LessonRow {
  key: number;
  day: string;
  title: string;
  provider: string;
  ref: string;
  status: LessonStatus;
}

function lessonRows(lessons: YogaLesson[]): LessonRow[] {
  return lessons.map((l, i) => ({
    key: i,
    day: String(l.dayNumber),
    title: l.title ?? '',
    provider: l.videoProvider ?? '',
    ref: l.videoRef ?? '',
    status: l.status,
  }));
}

function LessonsCard({ course, canManage }: { course: YogaCourseDetail; canManage: boolean }) {
  const uid = useId();
  const save = useSaveYogaLessons();
  const card = useCardState(lessonRows(course.lessons));
  const rows = card.value;
  const setRows = card.setValue;
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState<LessonRow | null>(null);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const patch = (key: number, p: Partial<LessonRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  // Days are compared as numbers, so "07" and "7" are the same day.
  const dayCounts = new Map<number, number>();
  rows.forEach((r) => {
    if (DIGITS.test(r.day.trim())) dayCounts.set(Number(r.day), (dayCounts.get(Number(r.day)) ?? 0) + 1);
  });
  const rowProblem = (r: LessonRow): string => {
    if (!DIGITS.test(r.day.trim()) || Number(r.day) < 1) return 'Day must be a whole number, at least 1.';
    if ((dayCounts.get(Number(r.day)) ?? 0) > 1) return 'Another lesson uses this day.';
    if (r.status === 'ready' && (!r.provider.trim() || !r.ref.trim())) return 'A ready lesson needs a video provider and reference.';
    return '';
  };

  function add() {
    const max = rows.reduce((m, r) => Math.max(m, DIGITS.test(r.day.trim()) ? Number(r.day) : 0), 0);
    const key = rows.reduce((m, r) => Math.max(m, r.key), -1) + 1;
    setRows((rs) => [...rs, { key, day: String(max + 1), title: '', provider: '', ref: '', status: 'coming_soon' }]);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (card.stale) setConfirming(true);
    else void run();
  }

  async function run() {
    setConfirming(false);
    setErr('');
    setOk('');
    const bad = rows.find((r) => !DIGITS.test(r.day.trim()) || Number(r.day) < 1);
    if (bad) return setErr('Every lesson needs a day number of 1 or more, in digits only.');
    try {
      const saved = await save.mutateAsync({
        id: course.id,
        lessons: rows.map((r) => ({
          dayNumber: Number(r.day),
          title: r.title.trim() || null,
          videoProvider: r.provider.trim() || null,
          videoRef: r.ref.trim() || null,
          status: r.status,
        })),
      });
      card.reseed(lessonRows(saved.lessons));
      setOk(`Saved ${saved.lessons.length} lessons.`);
    } catch (e2) {
      setErr(yogaError(e2).message);
    }
  }

  const ready = rows.filter((r) => r.status === 'ready').length;
  return (
    <form className="card card-body yoga-section yoga-lessons" onSubmit={submit} aria-labelledby={`${uid}-h`}>
      <div className="card-head">
        <div>
          <h3 id={`${uid}-h`}>Lessons</h3>
          <p>
            {ready} of {rows.length} ready. Saving sends the whole list; lessons removed here are removed from the course.
          </p>
        </div>
        {canManage && (
          <button type="button" className="btn" onClick={add}>
            <Plus size={16} aria-hidden="true" />
            Add lesson
          </button>
        )}
      </div>
      {card.stale && <StaleNotice onReload={card.reload} />}
      <Msg err={err} ok={ok} />
      {rows.length === 0 ? (
        <p className="muted">No lessons yet.</p>
      ) : (
        <div className="card yoga-scroll">
          <table>
            <thead>
              <tr>
                <th className="col-day">Day</th>
                <th>Title</th>
                <th className="col-provider">Video provider</th>
                <th>Video reference</th>
                <th className="col-status">Status</th>
                {canManage && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const problem = rowProblem(r);
                const n = `lesson day ${r.day || '?'}`;
                return (
                  <tr key={r.key}>
                    <td className="col-day">
                      <input className="input" aria-label={`Day number, ${n}`} inputMode="numeric" disabled={!canManage} value={r.day} onChange={(e) => patch(r.key, { day: e.target.value })} />
                    </td>
                    <td>
                      <input className="input" aria-label={`Title, ${n}`} maxLength={200} disabled={!canManage} value={r.title} onChange={(e) => patch(r.key, { title: e.target.value })} />
                      {problem && <span className="yoga-cell-err">{problem}</span>}
                    </td>
                    <td className="col-provider">
                      <input className="input" aria-label={`Video provider, ${n}`} maxLength={40} disabled={!canManage} value={r.provider} onChange={(e) => patch(r.key, { provider: e.target.value })} />
                    </td>
                    <td>
                      <input className="input" aria-label={`Video reference, ${n}`} maxLength={500} disabled={!canManage} value={r.ref} onChange={(e) => patch(r.key, { ref: e.target.value })} />
                    </td>
                    <td className="col-status">
                      <select aria-label={`Status, ${n}`} disabled={!canManage} value={r.status} onChange={(e) => patch(r.key, { status: e.target.value as LessonStatus })}>
                        {(Object.keys(LESSON_STATUS_LABEL) as LessonStatus[]).map((s) => (
                          <option key={s} value={s}>
                            {LESSON_STATUS_LABEL[s]}
                          </option>
                        ))}
                      </select>
                    </td>
                    {canManage && (
                      <td>
                        <button type="button" className="icon-btn danger" aria-label={`Remove ${n}`} title="Remove" onClick={() => setRemoving(r)}>
                          <Trash size={16} aria-hidden="true" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {canManage && (
        <div style={{ marginTop: 12 }}>
          <button className="btn btn-primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save lessons'}
          </button>
        </div>
      )}
      {confirming && <OverwriteConfirm what="lessons" busy={save.isPending} onConfirm={() => void run()} onClose={() => setConfirming(false)} />}
      {removing && (
        <ConfirmDialog
          title="Remove this lesson?"
          confirmLabel="Remove lesson"
          onClose={() => setRemoving(null)}
          onConfirm={() => {
            setRows((rs) => rs.filter((r) => r.key !== removing.key));
            setRemoving(null);
          }}
        >
          Day {removing.day} {removing.title ? `(${removing.title})` : ''} is removed from the list. It leaves the course when you save lessons.
        </ConfirmDialog>
      )}
    </form>
  );
}

// ---------- prices ----------

interface PriceRow {
  key: number;
  id?: string;
  label: string;
  rupees: string;
  days: string;
  active: boolean;
}

function priceRows(options: YogaPriceOption[]): PriceRow[] {
  return options.map((o, i) => ({
    key: i,
    id: o.id,
    label: o.label,
    rupees: paiseToRupees(o.amount),
    days: String(o.accessDays),
    active: o.isActive,
  }));
}

function PricesCard({ course, canManage }: { course: YogaCourseDetail; canManage: boolean }) {
  const uid = useId();
  const save = useSaveYogaPrices();
  const card = useCardState(priceRows(course.priceOptions));
  const rows = card.value;
  const setRows = card.setValue;
  const [confirming, setConfirming] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const patch = (key: number, p: Partial<PriceRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (card.stale) setConfirming(true);
    else void run();
  }

  async function run() {
    setConfirming(false);
    setErr('');
    setOk('');
    const options = [];
    for (const r of rows) {
      const amount = rupeesToPaise(r.rupees);
      const days = DIGITS.test(r.days.trim()) ? Number(r.days) : NaN;
      if (!r.label.trim()) return setErr('Every price option needs a name.');
      if (amount === null || amount < 100) return setErr(`“${r.label}”: enter a price in rupees, at least 1.00, with up to two decimals.`);
      if (!Number.isInteger(days) || days < 1 || days > 3650) return setErr(`“${r.label}”: access must be a whole number of days from 1 to 3650.`);
      options.push({ ...(r.id ? { id: r.id } : {}), label: r.label.trim(), amount, accessDays: days, isActive: r.active });
    }
    try {
      const saved = await save.mutateAsync({ id: course.id, options });
      // Reseed from the response, so rows added here now carry their ids and a second save updates them.
      card.reseed(priceRows(saved.options));
      setOk('Prices saved.');
    } catch (e2) {
      setErr(yogaError(e2).message);
    }
  }

  return (
    <form className="card card-body yoga-section" onSubmit={submit} aria-labelledby={`${uid}-h`}>
      <div className="card-head">
        <div>
          <h3 id={`${uid}-h`}>Price options</h3>
          <p>Prices are in rupees. An option that is not active is hidden from customers; options are never deleted.</p>
        </div>
        {canManage && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              const key = rows.reduce((m, r) => Math.max(m, r.key), -1) + 1;
              setRows((rs) => [...rs, { key, label: '', rupees: '', days: '30', active: true }]);
            }}
          >
            <Plus size={16} aria-hidden="true" />
            Add option
          </button>
        )}
      </div>
      {card.stale && <StaleNotice onReload={card.reload} />}
      <Msg err={err} ok={ok} />
      {rows.length === 0 ? (
        <p className="muted">No price options yet.</p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Price (₹)</th>
                <th>Access (days)</th>
                <th>Active</th>
                {canManage && <th aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.key}>
                  <td>
                    <input className="input" aria-label={`Name, option ${i + 1}`} maxLength={80} disabled={!canManage} value={r.label} onChange={(e) => patch(r.key, { label: e.target.value })} />
                  </td>
                  <td>
                    <input className="input" aria-label={`Price in rupees, option ${i + 1}`} inputMode="decimal" disabled={!canManage} value={r.rupees} onChange={(e) => patch(r.key, { rupees: e.target.value })} />
                  </td>
                  <td>
                    <input className="input" aria-label={`Access days, option ${i + 1}`} inputMode="numeric" disabled={!canManage} value={r.days} onChange={(e) => patch(r.key, { days: e.target.value })} />
                  </td>
                  <td>
                    <label>
                      <input type="checkbox" disabled={!canManage} checked={r.active} onChange={(e) => patch(r.key, { active: e.target.checked })} />{' '}
                      {r.active ? 'Active' : 'Inactive'}
                    </label>
                  </td>
                  {canManage && (
                    <td>
                      {!r.id && (
                        <button type="button" className="icon-btn danger" aria-label={`Remove option ${i + 1}`} title="Remove" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                          <Trash size={16} aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canManage && (
        <div style={{ marginTop: 12 }}>
          <button className="btn btn-primary" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : 'Save prices'}
          </button>
        </div>
      )}
      {confirming && <OverwriteConfirm what="prices" busy={save.isPending} onConfirm={() => void run()} onClose={() => setConfirming(false)} />}
    </form>
  );
}
