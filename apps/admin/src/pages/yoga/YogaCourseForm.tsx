import { useEffect, useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  paiseToRupees,
  rupeesToPaise,
  useCreateYogaCourse,
  useUpdateYogaCourse,
  useYogaCategories,
  useYogaCourse,
  type CourseRowOnly,
  yogaError,
  type CourseInput,
  type CourseStatus,
  type YogaCourseDetail,
} from '../../lib/yoga-api';
import { useAuth } from '../../lib/auth';
import BackLink from '../../components/BackLink';
import { BlockSkeleton } from '../../components/Skeleton';
import { ConfirmDialog } from './YogaDialogs';
import { COURSE_STATUS_LABEL } from './YogaCourses';
import './yoga.css';

const STATUSES: CourseStatus[] = ['hidden', 'coming_soon', 'live'];

const DIGITS = /^\d+$/;
const AUREVA_ID = /^[a-z0-9_]{1,64}$/;

/** Keyed on the course id, so state is never shared between two courses. */
export default function YogaCourseForm() {
  const { id } = useParams();
  return <CourseScreen key={id ?? 'new'} id={id} />;
}

function CourseScreen({ id }: { id: string | undefined }) {
  const { role } = useAuth();
  const canManage = role === 'owner' || role === 'manager';
  const { data: course, error, dataUpdatedAt, refetch } = useYogaCourse(id);
  // The form is seeded only from data fetched during this visit, never from a cached copy.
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
    price: course?.price != null ? paiseToRupees(course.price) : '',
    aurevaCourseId: course?.aurevaCourseId ?? '',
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
  // "Live" needs both answers; the server enforces it too (409 not_sellable).
  const sellable = rupeesToPaise(f.price) !== null && Number(f.price) > 0 && AUREVA_ID.test(f.aurevaCourseId.trim());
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
    const priceText = f.price.trim();
    const price = priceText === '' ? null : rupeesToPaise(priceText);
    if (priceText !== '' && (price === null || price < 1)) return setErr('Price must be an amount in rupees above zero, for example 1999 or 1999.50.');
    const aurevaCourseId = f.aurevaCourseId.trim();
    if (aurevaCourseId !== '' && !AUREVA_ID.test(aurevaCourseId))
      return setErr('Aureva course ID can use lowercase letters, digits and underscores only, up to 64 characters.');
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
      price,
      aurevaCourseId: aurevaCourseId || null,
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
            <select
              id={`${uid}-status`}
              value={f.status}
              aria-describedby={sellable ? undefined : `${uid}-status-h`}
              onChange={(e) => set('status', e.target.value as CourseStatus)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s} disabled={s === 'live' && !sellable && f.status !== 'live'}>
                  {COURSE_STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            {!sellable && (
              <span id={`${uid}-status-h`} className="field-hint">
                Live needs a price and an Aureva course ID. Set both first.
              </span>
            )}
          </div>
          <div className="field">
            <label htmlFor={`${uid}-price`}>Price (₹)</label>
            <input
              id={`${uid}-price`}
              className="input"
              inputMode="decimal"
              placeholder="1999"
              value={f.price}
              onChange={(e) => set('price', e.target.value)}
            />
            <span className="field-hint">One-time payment, in rupees. Empty means not priced.</span>
          </div>
          <div className="field">
            <label htmlFor={`${uid}-aid`}>Aureva course ID</label>
            <input
              id={`${uid}-aid`}
              className="input"
              maxLength={64}
              autoCapitalize="none"
              spellCheck={false}
              placeholder="meru_dhanda"
              value={f.aurevaCourseId}
              onChange={(e) => set('aurevaCourseId', e.target.value)}
            />
            <span className="field-hint">Exactly as Aureva gives it: lowercase letters, digits, underscores.</span>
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
