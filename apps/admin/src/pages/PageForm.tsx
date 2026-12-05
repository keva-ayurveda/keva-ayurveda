import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useDeletePage, usePage, useSavePage } from '../lib/queries';
import RichTextEditor from '../components/RichTextEditor';
import { BlockSkeleton } from '../components/Skeleton';

const slugify = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export default function PageForm() {
  const { id } = useParams();
  const editing = !!id;
  const nav = useNavigate();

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

  const isArticle = type === 'article';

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
    const payload = {
      slug,
      title,
      body,
      seoTitle: seoTitle || null,
      seoDescription: seoDescription || null,
      status,
      type,
      // Article-only fields are cleared rather than carried over when a row is switched back
      // to a policy page, so a stale cover never resurfaces if it is switched to an article again.
      excerpt: isArticle ? excerpt || null : null,
      coverImage: isArticle ? coverImage || null : null,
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
      {(err || loadError) && <div className="err">{err || String(loadError)}</div>}

      <form id="page-form" onSubmit={save}>
        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <div className="row">
            <div className="field">
              <label>Title</label>
              <input
                className="input"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!slugTouched) setSlug(slugify(e.target.value));
                }}
                required
              />
            </div>
            <div className="field">
              <label>Slug (URL)</label>
              <input
                className="input"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(slugify(e.target.value));
                }}
                required
              />
            </div>
            <div className="field">
              <label>Type</label>
              <select value={type} onChange={(e) => setType(e.target.value as 'page' | 'article')}>
                <option value="page">Page (policies)</option>
                <option value="article">Journal article</option>
              </select>
            </div>
            <div className="field">
              <label>Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'draft' | 'published')}
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </div>
          </div>
          <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--muted, #6b7280)' }}>
            Live at <code>/{type === 'article' ? 'journal' : 'policies'}/{slug || '…'}</code>
          </p>
        </div>

        {isArticle && (
          <div className="card" style={{ padding: 24, marginBottom: 16 }}>
            <h3 style={{ marginTop: 0 }}>Journal</h3>
            <div className="field">
              <label>Excerpt</label>
              <textarea
                rows={2}
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                placeholder="One or two lines — shown on the journal index and used as the search description."
                maxLength={300}
              />
            </div>
            <div className="row">
              <div className="field">
                <label>Cover image path</label>
                <input
                  className="input"
                  value={coverImage}
                  onChange={(e) => setCoverImage(e.target.value)}
                  placeholder="products/cover.webp or a full https:// URL"
                />
              </div>
              <div className="field">
                <label>Published on</label>
                <input
                  type="date"
                  className="input"
                  value={publishedAt}
                  onChange={(e) => setPublishedAt(e.target.value)}
                />
              </div>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 12.5, color: 'var(--muted, #6b7280)' }}>
              Leave the date blank and it is stamped automatically the first time this article is
              published. Changing it reorders the journal index.
            </p>
          </div>
        )}

        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>Content</h3>
          <RichTextEditor value={body} onChange={setBody} placeholder="Write the page content…" />
        </div>

        <div className="card" style={{ padding: 24, marginBottom: 16 }}>
          <h3 style={{ marginTop: 0 }}>SEO</h3>
          <div className="field">
            <label>SEO title</label>
            <input
              className="input"
              value={seoTitle}
              onChange={(e) => setSeoTitle(e.target.value)}
            />
          </div>
          <div className="field">
            <label>SEO description</label>
            <textarea
              rows={2}
              value={seoDescription}
              onChange={(e) => setSeoDescription(e.target.value)}
            />
          </div>
        </div>

      </form>
    </>
  );
}
