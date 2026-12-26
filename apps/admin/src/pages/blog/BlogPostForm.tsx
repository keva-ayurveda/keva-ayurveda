import { useEffect, useId, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { checkSlug } from '@store/core';
import { fieldAttrs, requiredText } from '../../lib/field-attrs';
import {
  blogKeys,
  blogPostUrl,
  errorStatus,
  errorText,
  slugify,
  useBlogCategories,
  useBlogPost,
  useBlogTags,
  useCreateBlogCategory,
  useCreateBlogPost,
  useCreateBlogTag,
  useDeleteBlogPost,
  useUpdateBlogPost,
  type AdminPost,
  type AdminPostInput,
  type BlogPostStatus,
} from '../../lib/blog-api';
import BackLink from '../../components/BackLink';
import BlogBodyEditor from '../../components/blog/BlogBodyEditor';
import { BlockSkeleton } from '../../components/Skeleton';
import { ConfirmDialog } from '../../components/blog/BlogDialog';
import CategoryPicker from '../../components/blog/CategoryPicker';
import CoverImageField from '../../components/blog/CoverImageField';
import TagPicker from '../../components/blog/TagPicker';
import '../../components/blog/blog.css';

/** ISO timestamp → the local `yyyy-mm-ddThh:mm` an `<input type="datetime-local">` takes. */
function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

const isBlankHtml = (html: string) =>
  !/<(img|iframe|video)\b/i.test(html) && html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim() === '';

/** A publish date can be scheduled, but not more than a year ahead. */
const oneYearAhead = () => {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d;
};
const PUBLISH_AT_MESSAGE = 'Choose a date within the next year.';

export default function BlogPostForm() {
  const { id } = useParams();
  const editing = !!id;
  const nav = useNavigate();
  const qc = useQueryClient();
  const uid = useId();

  const { data: post, isLoading: loading, error: loadError } = useBlogPost(id);
  const { data: categories = [], isLoading: categoriesLoading } = useBlogCategories();
  const { data: tags = [] } = useBlogTags();
  const createPost = useCreateBlogPost();
  const updatePost = useUpdateBlogPost();
  const deletePost = useDeleteBlogPost();
  const createCategory = useCreateBlogCategory();
  const createTag = useCreateBlogTag();

  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [body, setBody] = useState('');
  const [excerpt, setExcerpt] = useState('');
  const [coverImage, setCoverImage] = useState('');
  const [coverAlt, setCoverAlt] = useState('');
  const [status, setStatus] = useState<BlogPostStatus>('draft');
  const [publishedAt, setPublishedAt] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [primaryCategoryId, setPrimaryCategoryId] = useState<string | null>(null);
  const [tagIds, setTagIds] = useState<string[]>([]);

  // What the server last had for the two fields that are only sent when they change.
  const [savedPublishedAt, setSavedPublishedAt] = useState('');
  /** The slug is the post's URL: once the post has been published it can no longer change. */
  const [slugLocked, setSlugLocked] = useState(false);
  const [source, setSource] = useState<string | null>(null);

  const [err, setErr] = useState('');
  // A new post lands on its own URL after the first save; the confirmation travels with it.
  const location = useLocation();
  const [ok, setOk] = useState(() => {
    const s = location.state as { saved?: unknown } | null;
    return typeof s?.saved === 'string' ? s.saved : '';
  });
  const [slugErr, setSlugErr] = useState('');
  const [bodyErr, setBodyErr] = useState('');
  const [publishedAtErr, setPublishedAtErr] = useState('');
  const [seoOpen, setSeoOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteErr, setDeleteErr] = useState('');
  const seededId = useRef<string | null>(null);

  function seed(p: AdminPost) {
    seededId.current = p.id;
    setTitle(p.title);
    setSlug(p.slug);
    setSlugTouched(true);
    setBody(p.body || '');
    setExcerpt(p.excerpt ?? '');
    setCoverImage(p.coverImage ?? '');
    setCoverAlt(p.coverAlt ?? '');
    setStatus(p.status);
    setPublishedAt(toLocalInput(p.publishedAt));
    setSavedPublishedAt(toLocalInput(p.publishedAt));
    setSlugLocked(!!p.publishedAt);
    setSeoTitle(p.seoTitle ?? '');
    setSeoDescription(p.seoDescription ?? '');
    setCategoryIds(p.categoryIds ?? []);
    setPrimaryCategoryId(p.primaryCategoryId ?? p.categoryIds?.[0] ?? null);
    setTagIds(p.tagIds ?? []);
    setSource(p.source ?? null);
    setSeoOpen(!!(p.seoTitle || p.seoDescription));
  }

  // Seed once per post id, not on every background refetch, or an edit in progress (e.g. after the
  // window regains focus) would be silently overwritten. A save seeds again from its own answer.
  useEffect(() => {
    if (post && seededId.current !== post.id) seed(post);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [post?.id]);

  const primary =
    primaryCategoryId && categoryIds.includes(primaryCategoryId) ? primaryCategoryId : (categoryIds[0] ?? null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setOk('');
    setSlugErr('');
    setBodyErr('');
    setPublishedAtErr('');
    if (status === 'published' && isBlankHtml(body)) {
      setBodyErr('Write the post before publishing it, or save it as a draft.');
      return;
    }
    const cleanSlug = slugify(slug);
    // A new post may leave the slug blank (the API makes one from the title); an edit may not.
    const slugProblem = slugLocked ? null : checkSlug(cleanSlug, { required: editing });
    if (slugProblem) {
      setSlugErr(slugProblem);
      return;
    }
    if (publishedAt) {
      const at = new Date(publishedAt);
      if (Number.isNaN(at.getTime()) || at > oneYearAhead()) {
        setPublishedAtErr(PUBLISH_AT_MESSAGE);
        return;
      }
    }

    const input: AdminPostInput = {
      title: title.trim(),
      body,
      excerpt: excerpt.trim() || null,
      coverImage: coverImage || null,
      coverAlt: coverAlt.trim() || null,
      seoTitle: seoTitle.trim() || null,
      seoDescription: seoDescription.trim() || null,
      status,
      categoryIds,
      primaryCategoryId: primary,
      tagIds,
    };
    // A locked slug is never sent (the API refuses a change after first publish). A blank slug on
    // a new post is left out so the API generates one from the title.
    if (!slugLocked && cleanSlug) input.slug = cleanSlug;
    // The date is sent only when it was changed here: left out, the API stamps it on first publish.
    if (publishedAt !== savedPublishedAt) {
      input.publishedAt = publishedAt ? new Date(publishedAt).toISOString() : null;
    }

    try {
      const saved = id ? await updatePost.mutateAsync({ id, input }) : await createPost.mutateAsync(input);
      qc.setQueryData(blogKeys.post(saved.id), saved);
      seed(saved);
      const message = saved.status === 'published' ? 'Saved. The post is live.' : 'Saved as a draft.';
      setOk(message);
      if (!id) nav(`/blog/${saved.id}`, { replace: true, state: { saved: message } });
    } catch (e2) {
      const text = errorText(e2);
      // 409: the slug is taken by another post, or was changed after the post was published.
      if (errorStatus(e2) === 409) setSlugErr(text);
      setErr(`The post was not saved. ${text}`);
    }
  }

  async function del() {
    if (!id) return;
    setDeleteErr('');
    try {
      await deletePost.mutateAsync(id);
      nav('/blog');
    } catch (e) {
      setDeleteErr(errorText(e));
    }
  }

  const saving = createPost.isPending || updatePost.isPending;
  const busy = saving || deletePost.isPending;
  const wasPublished = slugLocked && post?.status === 'published';

  if (editing && loading) {
    return (
      <>
        <div className="topbar">
          <div className="topbar-title">
            <BackLink to="/blog" label="Blog" />
            <h1>Edit post</h1>
          </div>
        </div>
        <div className="blog-editor">
          <BlockSkeleton lines={8} />
          <BlockSkeleton lines={5} />
        </div>
      </>
    );
  }

  if (editing && !post) {
    return (
      <>
        <div className="topbar">
          <div className="topbar-title">
            <BackLink to="/blog" label="Blog" />
            <h1>Edit post</h1>
          </div>
        </div>
        <div className="err" role="alert">
          This post could not be loaded. {loadError ? errorText(loadError) : ''}
        </div>
      </>
    );
  }

  const shownSlug = slugify(slug);
  const url = blogPostUrl(shownSlug || '…');

  return (
    <>
      <div className="topbar">
        <div className="topbar-title">
          <BackLink to="/blog" label="Blog" />
          <h1>
            {editing ? 'Edit post' : 'New post'}
            {editing && post && (
              <span className={`badge ${post.status === 'published' ? 'active' : 'draft'}`}>{post.status}</span>
            )}
          </h1>
        </div>
        {/* `form` ties the save button to the <form> below, so the actions can sit in the sticky header. */}
        <div className="topbar-actions">
          {editing && (
            <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)} disabled={busy}>
              Delete
            </button>
          )}
          {wasPublished && post && (
            <a className="btn btn-ghost" href={blogPostUrl(post.slug)} target="_blank" rel="noreferrer">
              <ExternalLink size={15} aria-hidden="true" />
              View post
            </a>
          )}
          <button className="btn btn-primary" form={`${uid}-form`} disabled={busy}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Create post'}
          </button>
        </div>
      </div>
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

      <form id={`${uid}-form`} className="blog-editor" onSubmit={save}>
        <div>
          <div className="card blog-card">
            <div className="field">
              <label htmlFor={`${uid}-title`}>Title</label>
              <input
                id={`${uid}-title`}
                className="input"
                {...requiredText}
                value={title}
                maxLength={200}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!slugTouched && !slugLocked) setSlug(slugify(e.target.value));
                }}
              />
            </div>
            <div className="field" data-error={slugErr || undefined}>
              <label htmlFor={`${uid}-slug`}>Slug</label>
              <input
                id={`${uid}-slug`}
                className="input"
                {...fieldAttrs.slug}
                autoComplete="off"
                value={slug}
                readOnly={slugLocked}
                required={editing && !slugLocked}
                aria-describedby={`${uid}-slug-hint`}
                aria-invalid={slugErr ? true : undefined}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlugErr('');
                  setSlug(slugify(e.target.value, true));
                }}
                onBlur={() => {
                  // An emptied slug on a new post goes back to following the title.
                  if (!slugLocked && !slugify(slug) && !editing) {
                    setSlugTouched(false);
                    setSlug(slugify(title));
                  } else if (!slugLocked) setSlug(slugify(slug));
                }}
              />
              <span className="field-hint" id={`${uid}-slug-hint`}>
                {slugLocked
                  ? 'The slug is the post’s URL. It is locked because this post has been published.'
                  : 'The slug is the post’s URL. It follows the title until you edit it, and locks once the post is published.'}
              </span>
            </div>
            <p className="blog-url">
              {wasPublished ? 'Live at ' : 'Will be live at '}
              {wasPublished && post ? (
                <a href={blogPostUrl(post.slug)} target="_blank" rel="noreferrer">
                  {blogPostUrl(post.slug)}
                </a>
              ) : (
                <code>{url}</code>
              )}
            </p>
          </div>

          <div className="card blog-card">
            <h3 id={`${uid}-body`}>Body</h3>
            <div role="group" aria-labelledby={`${uid}-body`}>
              <BlogBodyEditor
                value={body}
                onChange={(html) => {
                  setBody(html);
                  if (bodyErr) setBodyErr('');
                }}
                placeholder="Write the post…"
              />
            </div>
            {bodyErr && (
              <span className="err-inline" role="alert">
                {bodyErr}
              </span>
            )}
          </div>

          <div className="card blog-card">
            <div className="field">
              <label htmlFor={`${uid}-excerpt`}>Excerpt</label>
              <textarea
                id={`${uid}-excerpt`}
                rows={3}
                maxLength={500}
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
              />
              <span className="field-hint">One or two lines, shown with the post on the blog index.</span>
            </div>
          </div>

          <details
            className="card blog-card blog-details"
            open={seoOpen}
            onToggle={(e) => setSeoOpen(e.currentTarget.open)}
          >
            <summary>Search engine listing</summary>
            <div className="field">
              <label htmlFor={`${uid}-seo-title`}>SEO title</label>
              <input
                id={`${uid}-seo-title`}
                className="input"
                value={seoTitle}
                maxLength={200}
                placeholder={title}
                onChange={(e) => setSeoTitle(e.target.value)}
              />
              <span className="field-hint">
                <span className="blog-count">{seoTitle.length}</span> characters. Around 60 fit in search results.
                Leave blank to use the post title.
              </span>
            </div>
            <div className="field">
              <label htmlFor={`${uid}-seo-desc`}>SEO description</label>
              <textarea
                id={`${uid}-seo-desc`}
                rows={3}
                maxLength={500}
                value={seoDescription}
                placeholder={excerpt}
                onChange={(e) => setSeoDescription(e.target.value)}
              />
              <span className="field-hint">
                <span className="blog-count">{seoDescription.length}</span> characters. Around 155 fit in search
                results. Leave blank to use the excerpt.
              </span>
            </div>
          </details>
        </div>

        <div>
          <div className="card blog-card">
            <h3>Publishing</h3>
            <div className="field">
              <label htmlFor={`${uid}-status`}>Status</label>
              <select
                id={`${uid}-status`}
                value={status}
                onChange={(e) => setStatus(e.target.value as BlogPostStatus)}
              >
                <option value="draft">Draft</option>
                <option value="published">Published</option>
              </select>
            </div>
            <div className="field" data-error={publishedAtErr || undefined}>
              <label htmlFor={`${uid}-date`}>Publish date</label>
              <input
                id={`${uid}-date`}
                className="input"
                type="datetime-local"
                max={toLocalInput(oneYearAhead().toISOString())}
                value={publishedAt}
                aria-invalid={publishedAtErr ? true : undefined}
                onChange={(e) => {
                  setPublishedAt(e.target.value);
                  if (publishedAtErr) setPublishedAtErr('');
                }}
              />
              <span className="field-hint">
                Leave blank and it is set the first time the post is published. Posts are listed newest first.
              </span>
            </div>
            {source && <p className="blog-url">Imported from {source}</p>}
          </div>

          <div className="card blog-card">
            <h3>Cover</h3>
            <CoverImageField url={coverImage} alt={coverAlt} onUrl={setCoverImage} onAlt={setCoverAlt} />
          </div>

          <div className="card blog-card">
            <h3>Categories</h3>
            <CategoryPicker
              categories={categories}
              loading={categoriesLoading}
              value={categoryIds}
              primaryId={primary}
              onChange={(ids, p) => {
                setCategoryIds(ids);
                setPrimaryCategoryId(p);
              }}
              onCreate={(name) => createCategory.mutateAsync({ name })}
            />
          </div>

          <div className="card blog-card">
            <div className="field">
              <label htmlFor={`${uid}-tags`}>Tags</label>
              <TagPicker
                inputId={`${uid}-tags`}
                tags={tags}
                value={tagIds}
                onChange={setTagIds}
                onCreate={(name) => createTag.mutateAsync({ name })}
              />
            </div>
          </div>
        </div>
      </form>

      {confirmDelete && (
        <ConfirmDialog
          title="Delete this post?"
          confirmLabel="Delete post"
          busyLabel="Deleting…"
          busy={deletePost.isPending}
          error={deleteErr}
          onConfirm={() => void del()}
          onClose={() => {
            setConfirmDelete(false);
            setDeleteErr('');
          }}
        >
          “{post?.title || title}” will be removed for good
          {wasPublished ? ', and its page on the storefront will stop working' : ''}. This cannot be undone.
        </ConfirmDialog>
      )}
    </>
  );
}
