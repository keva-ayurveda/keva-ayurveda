import { useEffect, useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { checkRupees, checkSlug, checkText, checkWholeNumber, VALIDATION_MESSAGES } from '@store/core';
import { fieldAttrs, requiredText } from '../../lib/field-attrs';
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

/** Aureva's own course ids (not a shared rule: only this integration has them). */
const AUREVA_ID = /^[a-z0-9_]{1,64}$/;
const AUREVA_ID_PATTERN = AUREVA_ID.source.replace(/^\^|\$$/g, '');
const AUREVA_ID_MESSAGE = 'Aureva course ID can use lowercase letters, digits and underscores only, up to 64 characters.';
/** The API's bounds (apps/api/src/lib/yoga-admin.ts). */
const SLUG_MIN = 2;
const SLUG_MAX_LEN = 80;
const LENGTH_MAX_DAYS = 3650;
const POSITION_MAX = 100_000;
/** At least ₹1: a priced course is sold through Razorpay. */
const PRICE_MIN_PAISE = 100;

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

type DetailsForm = ReturnType<typeof detailsInit>;
/** What is wrong with a field, shown under it. */
type DetailsErrors = Partial<Record<keyof DetailsForm, string>>;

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
  const [errors, setErrors] = useState<DetailsErrors>({});
  const [slugErr, setSlugErr] = useState('');
  const [ok, setOk] = useState('');
  const set = <K extends keyof DetailsForm>(k: K, v: DetailsForm[K]) => {
    card.setValue((p) => ({ ...p, [k]: v }));
    setErrors((e) => (e[k] ? { ...e, [k]: undefined } : e));
    if (k === 'slug') setSlugErr('');
  };
  const locked = course?.status === 'live';
  // "Live" needs both answers; the server enforces it too (409 not_sellable).
  const pricePaise = rupeesToPaise(f.price);
  const sellable = pricePaise !== null && pricePaise >= PRICE_MIN_PAISE && AUREVA_ID.test(f.aurevaCourseId.trim());
  const busy = create.isPending || update.isPending;
  const slugMessage = errors.slug || slugErr;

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
    const problems: DetailsErrors = {};
    const put = (k: keyof DetailsForm, problem: string | null) => {
      if (problem) problems[k] = problem;
    };
    put('title', checkText(f.title, { max: 160 }));
    put('slug', checkSlug(f.slug, { max: SLUG_MAX_LEN }) ?? (f.slug.trim().length < SLUG_MIN ? VALIDATION_MESSAGES.tooShort(SLUG_MIN) : null));
    put('categoryId', f.categoryId ? null : VALIDATION_MESSAGES.required);
    put('lengthDays', checkWholeNumber(f.lengthDays, { required: false, min: 1, max: LENGTH_MAX_DAYS }));
    put('position', checkWholeNumber(f.position, { min: 0, max: POSITION_MAX }));
    put('price', checkRupees(f.price, { required: false, minPaise: PRICE_MIN_PAISE }));
    const aurevaCourseId = f.aurevaCourseId.trim();
    if (aurevaCourseId !== '' && !AUREVA_ID.test(aurevaCourseId)) problems.aurevaCourseId = AUREVA_ID_MESSAGE;
    setErrors(problems);
    if (Object.keys(problems).length) return;

    const lenText = f.lengthDays.trim();
    const input: CourseInput = {
      slug: f.slug.trim(),
      title: f.title.trim(),
      categoryId: f.categoryId,
      subtitle: f.subtitle.trim() || null,
      description: f.description.trim() || null,
      keywords: f.keywords.trim() || null,
      lengthDays: lenText === '' ? null : Number(lenText),
      status: f.status,
      position: Number(f.position.trim()),
      price: f.price.trim() === '' ? null : pricePaise,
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
          <div className="field" data-error={errors.title || undefined}>
            <label htmlFor={`${uid}-title`}>Title</label>
            <input
              id={`${uid}-title`}
              className="input"
              {...requiredText}
              maxLength={160}
              value={f.title}
              aria-invalid={errors.title ? true : undefined}
              onChange={(e) => set('title', e.target.value)}
            />
          </div>
          {/* The message is shown in the hint's place (yoga-cell-err); data-error="" only turns the field red. */}
          <div className="field" data-error={slugMessage ? '' : undefined}>
            <label htmlFor={`${uid}-slug`}>Slug (web address)</label>
            <input
              id={`${uid}-slug`}
              className="input"
              {...fieldAttrs.slug}
              required
              minLength={SLUG_MIN}
              maxLength={SLUG_MAX_LEN}
              value={f.slug}
              aria-invalid={slugMessage ? true : undefined}
              aria-describedby={`${uid}-slug-h`}
              onChange={(e) => set('slug', e.target.value)}
            />
            <span id={`${uid}-slug-h`} className={slugMessage ? 'yoga-cell-err' : 'field-hint'} role={slugMessage ? 'alert' : undefined}>
              {slugMessage ||
                (locked
                  ? 'The course is live, so the slug cannot change. Set it to hidden or coming soon to change it.'
                  : 'Lowercase letters, digits and hyphens.')}
            </span>
          </div>
          <div className="field" data-error={errors.categoryId || undefined}>
            <label htmlFor={`${uid}-cat`}>Category</label>
            <select
              id={`${uid}-cat`}
              required
              value={f.categoryId}
              aria-invalid={errors.categoryId ? true : undefined}
              onChange={(e) => set('categoryId', e.target.value)}
            >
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
          <div className="field" data-error={errors.price || undefined}>
            <label htmlFor={`${uid}-price`}>Price per month (₹)</label>
            <input
              id={`${uid}-price`}
              className="input"
              {...fieldAttrs.rupees}
              placeholder="1999"
              value={f.price}
              aria-invalid={errors.price ? true : undefined}
              onChange={(e) => set('price', e.target.value)}
            />
            <span className="field-hint">For one month of access, in rupees. A customer who picks more months pays this times the months. Empty means not priced.</span>
          </div>
          <div className="field" data-error={errors.aurevaCourseId || undefined}>
            <label htmlFor={`${uid}-aid`}>Aureva course ID</label>
            <input
              id={`${uid}-aid`}
              className="input"
              maxLength={64}
              pattern={AUREVA_ID_PATTERN}
              data-message={AUREVA_ID_MESSAGE}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="meru_dhanda"
              value={f.aurevaCourseId}
              aria-invalid={errors.aurevaCourseId ? true : undefined}
              onChange={(e) => set('aurevaCourseId', e.target.value)}
            />
            <span className="field-hint">Exactly as Aureva gives it: lowercase letters, digits, underscores.</span>
          </div>
          <div className="field" data-error={errors.lengthDays || undefined}>
            <label htmlFor={`${uid}-len`}>Length in days (optional)</label>
            <input
              id={`${uid}-len`}
              className="input"
              {...fieldAttrs.wholeNumber}
              maxLength={4}
              value={f.lengthDays}
              aria-invalid={errors.lengthDays ? true : undefined}
              onChange={(e) => set('lengthDays', e.target.value)}
            />
          </div>
          <div className="field" data-error={errors.position || undefined}>
            <label htmlFor={`${uid}-pos`}>Order in lists</label>
            <input
              id={`${uid}-pos`}
              className="input"
              {...fieldAttrs.wholeNumber}
              required
              maxLength={6}
              value={f.position}
              aria-invalid={errors.position ? true : undefined}
              onChange={(e) => set('position', e.target.value)}
            />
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
