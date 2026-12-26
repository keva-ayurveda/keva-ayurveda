import { useEffect, useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { checkIsoDate, checkSlug, checkText, checkUrl, slugify } from '@store/core';
import { fieldAttrs, requiredText } from '../lib/field-attrs';
import { useDeletePage, usePage, useSavePage } from '../lib/queries';
import RichTextEditor from '../components/RichTextEditor';
import { BlockSkeleton } from '../components/Skeleton';

/** Past these the SERP truncates, so the counter turns amber as a nudge, not a block (as CollectionForm does). */
const SEO_TITLE_MAX = 60;
const SEO_DESC_MAX = 160;

/** Live character count for the two search fields; the hard caps (70 / 200) are the inputs' maxLength. */
function CharCount({ value, max }: { value: string; max: number }) {
  if (!value) return null;
  const over = value.length > max;
  return (
    <span style={{ fontSize: 11.5, fontWeight: 600, color: over ? 'var(--accent)' : 'var(--muted)' }}>
      {value.length}/{max}
      {over ? ' — will be truncated in search results' : ''}
    </span>
  );
}

/** The editor's HTML with nothing in it: no text and no embedded media. */
const isBlankHtml = (html: string) =>
  !/<(img|iframe|video)\b/i.test(html) && html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() === '';

/** A journal article can be dated ahead, but not more than a year. */
function yearAhead(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

type Field = 'title' | 'slug' | 'coverImage' | 'publishedAt' | 'body';
type Errors = Partial<Record<Field, string>>;

export default function PageForm() {
  const { id } = useParams();
  const editing = !!id;
  const nav = useNavigate();
  const uid = useId();

  const { data: page, isLoading: loading, error: loadError } = usePage(id);
  const savePage = useSavePage(id);
  const deletePage = useDeletePage();

  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [type, setType] = useState<'page' | 'article'>('page');
  const [excerpt, setExcerpt] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [publishedAt, setPublishedAt] = useState('');
  const [err, setErr] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  const isArticle = type === 'article';
  const clearError = (field: Field) => setErrors((e) => (e[field] ? { ...e, [field]: undefined } : e));

  // Seed once per page id — not on every background refetch, or an in-progress edit (e.g. after
  // the window regains focus) would get silently overwritten mid-editing.
  useEffect(() => {
    if (!page) return;
    setSlug(page.slug);
    setTitle(page.title);
    setBody(page.body || '');
    setSeoTitle(page.seoTitle || '');
    setSeoDescription(page.seoDescription || '');
    setStatus(page.status);
    setType(page.type || 'page');
    setExcerpt(page.excerpt || '');
    setCoverImage(page.coverImage || '');
    // <input type="date"> only accepts yyyy-mm-dd; the API returns a full ISO timestamp.
    setPublishedAt(page.publishedAt ? page.publishedAt.slice(0, 10) : '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.id]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    const cleanSlug = slugify(slug);
    const cover = coverImage.trim();
    const problems: Errors = {};
    const put = (field: Field, problem: string | null) => {
      if (problem) problems[field] = problem;
    };
    put('title', checkText(title, { max: 200 }));
    put('slug', checkSlug(cleanSlug));
    if (isArticle) {
      // A path on this site ("/images/cover.webp") or a full web address.
      if (cover && !cover.startsWith('/')) put('coverImage', checkUrl(cover));
      put('publishedAt', checkIsoDate(publishedAt, { required: false, max: yearAhead() }));
    }
    if (status === 'published' && isBlankHtml(body)) {
      put('body', 'Write the page content before publishing it, or save it as a draft.');
    }
    setErrors(problems);
    if (Object.keys(problems).length) return;

    const payload = {
      slug: cleanSlug,
      title: title.trim(),
      body,
      seoTitle: seoTitle.trim() || null,
      seoDescription: seoDescription.trim() || null,
      status,
      type,
      // Article-only fields are cleared rather than carried over when a row is switched back
      // to a policy page, so a stale cover never resurfaces if it is switched to an article again.
      excerpt: isArticle ? excerpt.trim() || null : null,
      coverImage: isArticle ? cover || null : null,
      publishedAt: isArticle && publishedAt ? new Date(publishedAt).toISOString() : null,
    };
    try {
      await savePage.mutateAsync(payload);
      nav('/content');
    } catch (e2) {
      setErr(String(e2));
    }
  }

  async function del() {
    if (!confirm(`Delete the “${title}” page?`)) return;
    try {
      await deletePage.mutateAsync(id!);
      nav('/content');
    } catch (e) {
      setErr(String(e));
    }
  }

  const saving = savePage.isPending || deletePage.isPending;

  if (loading) {
    return (
      <>
        <div className="topbar">
          <h1>Edit page</h1>
        </div>
        <BlockSkeleton lines={5} />
      </>
    );
  }

  return (
    <>
      <div className="topbar">
        <h1>{editing ? 'Edit page' : 'New page'}</h1>
        {/* `form` ties these to the <form> below, so the actions can sit up here in the sticky
            header while the submit button still submits it. */}
        <div className="topbar-actions">
          {editing && (
            <button type="button" className="btn btn-danger" onClick={del} disabled={saving}>
              Delete
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={() => nav('/content')}>
            Cancel
          </button>
          <button className="btn btn-primary" form="page-form" disabled={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Create page'}
          </button>
        </div>
      </div>
      {(err || loadError) && (
        <div className="err" role="alert">
          {err || String(loadError)}
        </div>
      )}

      <form id="page-form" onSubmit={save}>
        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <div className="row">
            <div className="field" data-error={errors.title || undefined}>
              <label htmlFor={`${uid}-title`}>Title</label>
              <input
                id={`${uid}-title`}
                className="input"
                {...requiredText}
                maxLength={200}
                value={title}
                aria-invalid={errors.title ? true : undefined}
                onChange={(e) => {
                  setTitle(e.target.value);
                  clearError('title');
                  if (!slugTouched) setSlug(slugify(e.target.value));
                }}
              />
            </div>
            <div className="field" data-error={errors.slug || undefined}>
              <label htmlFor={`${uid}-slug`}>Slug (URL)</label>
              <input
                id={`${uid}-slug`}
                className="input"
                {...fieldAttrs.slug}
                autoComplete="off"
                required
                value={slug}
                aria-invalid={errors.slug ? true : undefined}
                onChange={(e) => {
                  setSlugTouched(true);
                  clearError('slug');
                  setSlug(e.target.value);
                }}
                // Tidied when the field is left, so a hyphen can be typed mid-word.
                onBlur={() => setSlug(slugify(slug))}
              />
            </div>
            <div className="field">
              <label htmlFor={`${uid}-type`}>Type</label>
              <select id={`${uid}-type`} value={type} onChange={(e) => setType(e.target.value as 'page' | 'article')}>
                <option value="page">Page (policies)</option>
                <option value="article">Journal article</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor={`${uid}-status`}>Status</label>
              <select
                id={`${uid}-status`}
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as 'draft' | 'published');
                  clearError('body');
                }}
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </div>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
            Live at <code>/{type === 'article' ? 'journal' : 'policies'}/{slugify(slug) || '…'}</code>
          </p>
        </div>

        {isArticle && (
          <div className="card" style={{ padding: 24, marginBottom: 16 }}>
            <h3 style={{ marginTop: 0 }}>Journal</h3>
            <div className="field">
              <label htmlFor={`${uid}-excerpt`}>Excerpt</label>
              <textarea
                id={`${uid}-excerpt`}
                rows={2}
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                placeholder="One or two lines — shown on the journal index and used as the search description."
                maxLength={300}
              />
            </div>
            <div className="row">
              <div className="field" data-error={errors.coverImage || undefined}>
                <label htmlFor={`${uid}-cover`}>Cover image path</label>
                {/* type="text", no pattern: a path on this site ("/images/cover.webp") is fine too; save() checks a
                    full address with the shared URL rule. The rest of the bundle (keyboard, no autocorrect, length) stays. */}
                <input
                  id={`${uid}-cover`}
                  className="input"
                  {...fieldAttrs.url}
                  type="text"
                  pattern={undefined}
                  value={coverImage}
                  aria-invalid={errors.coverImage ? true : undefined}
                  onChange={(e) => {
                    setCoverImage(e.target.value);
                    clearError('coverImage');
                  }}
                  placeholder="/images/cover.webp or a full https:// URL"
                />
              </div>
              <div className="field" data-error={errors.publishedAt || undefined}>
                <label htmlFor={`${uid}-published`}>Published on</label>
                <input
                  id={`${uid}-published`}
                  type="date"
                  className="input"
                  max={yearAhead()}
                  value={publishedAt}
                  aria-invalid={errors.publishedAt ? true : undefined}
                  onChange={(e) => {
                    setPublishedAt(e.target.value);
                    clearError('publishedAt');
                  }}
                />
              </div>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--muted)' }}>
              Leave the date blank and it is stamped automatically the first time this article is
              published. Changing it reorders the journal index.
            </p>
          </div>
        )}

        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Content</h3>
          <RichTextEditor
            value={body}
            onChange={(html) => {
              setBody(html);
              clearError('body');
            }}
            placeholder="Write the page content…"
          />
          {errors.body && (
            <span className="err-inline" role="alert">
              {errors.body}
            </span>
          )}
        </div>

        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>SEO</h3>
          <div className="field">
            <label htmlFor={`${uid}-seo-title`}>SEO title</label>
            <input
              id={`${uid}-seo-title`}
              className="input"
              value={seoTitle}
              maxLength={70}
              onChange={(e) => setSeoTitle(e.target.value)}
            />
            <CharCount value={seoTitle} max={SEO_TITLE_MAX} />
          </div>
          <div className="field">
            <label htmlFor={`${uid}-seo-desc`}>SEO description</label>
            <textarea
              id={`${uid}-seo-desc`}
              rows={2}
              value={seoDescription}
              maxLength={200}
              onChange={(e) => setSeoDescription(e.target.value)}
            />
            <CharCount value={seoDescription} max={SEO_DESC_MAX} />
          </div>
        </div>

      </form>
    </>
  );
}
