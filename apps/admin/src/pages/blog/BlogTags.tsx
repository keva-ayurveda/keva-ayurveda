import { useId, useState } from 'react';
import { Merge, Pencil, Search, SearchX, Tags, Trash } from 'lucide-react';
import { checkSlug } from '@store/core';
import { fieldAttrs, requiredText } from '../../lib/field-attrs';
import {
  errorStatus,
  errorText,
  slugify,
  useBlogTags,
  useDeleteBlogTag,
  useMergeBlogTag,
  useUpdateBlogTag,
  type BlogTagWithCount,
} from '../../lib/blog-api';
import { TableCardSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import BlogTabs from '../../components/blog/BlogTabs';
import { ConfirmDialog, Dialog } from '../../components/blog/BlogDialog';
import { useDebounced } from './useDebounced';

const HEADERS = ['Tag', 'Slug', 'Posts', ''];
const posts = (n: number) => `${n} post${n === 1 ? '' : 's'}`;
/** The longest search text worth sending. */
const SEARCH_MAX = 80;

type Action = { kind: 'rename' | 'merge' | 'delete'; tag: BlogTagWithCount };

export default function BlogTags() {
  const [q, setQ] = useState('');
  const search = useDebounced(q.trim());
  const { data, isLoading, isPlaceholderData, error, refetch } = useBlogTags(search);
  const del = useDeleteBlogTag();
  const [action, setAction] = useState<Action | null>(null);
  const [ok, setOk] = useState('');
  const [dialogErr, setDialogErr] = useState('');

  const items = data ?? [];
  const close = () => {
    setAction(null);
    setDialogErr('');
  };
  const done = (message: string) => {
    close();
    setOk(message);
  };

  async function remove(tag: BlogTagWithCount) {
    setDialogErr('');
    try {
      await del.mutateAsync(tag.id);
      done(`Deleted “${tag.name}”.`);
    } catch (e) {
      setDialogErr(errorText(e));
    }
  }

  return (
    <>
      <div className="topbar">
        <h1>
          Blog
          {!isLoading && !search && items.length > 0 && (
            <span className="topbar-count">
              {items.length} {items.length === 1 ? 'tag' : 'tags'}
            </span>
          )}
        </h1>
        <div className="topbar-actions">
          <BlogTabs />
        </div>
      </div>
      {error && (
        <div className="err" role="alert">
          <span>Tags could not be loaded. {String(error)}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
      {ok && (
        <div className="ok" role="status">
          {ok}
        </div>
      )}
      {isLoading ? (
        <TableCardSkeleton headers={HEADERS} rows={8} />
      ) : !data ? null : items.length === 0 && !search ? (
        <EmptyState card icon={Tags} title="No tags yet">
          Tags are added from the post editor: type a new name in a post’s Tags box and press Enter.
        </EmptyState>
      ) : (
        <div className="card">
          <div className="card-toolbar">
            <label className="search-field">
              <Search size={15} aria-hidden="true" />
              <input
                className="input"
                type="search"
                aria-label="Search tags"
                placeholder="Search tags"
                maxLength={SEARCH_MAX}
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            {search && (
              <span className="toolbar-meta" aria-live="polite">
                {items.length} match{items.length === 1 ? '' : 'es'}
              </span>
            )}
          </div>
          {items.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No tags match"
              action={
                <button type="button" className="btn" onClick={() => setQ('')}>
                  Clear search
                </button>
              }
            >
              Try another name.
            </EmptyState>
          ) : (
            <div className="table-scroll" aria-busy={isPlaceholderData}>
              <table>
                <thead>
                  <tr>
                    <th>Tag</th>
                    <th>Slug</th>
                    <th className="num">Posts</th>
                    <th aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {items.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <b>{t.name}</b>
                      </td>
                      <td className="muted">{t.slug}</td>
                      <td className="num">{t.postCount}</td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => setAction({ kind: 'rename', tag: t })}
                            aria-label={`Rename ${t.name}`}
                            title="Rename"
                          >
                            <Pencil size={16} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => setAction({ kind: 'merge', tag: t })}
                            aria-label={`Merge ${t.name} into another tag`}
                            title="Merge into another tag"
                          >
                            <Merge size={16} aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="icon-btn danger"
                            onClick={() => setAction({ kind: 'delete', tag: t })}
                            aria-label={`Delete ${t.name}`}
                            title="Delete"
                          >
                            <Trash size={16} aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {action?.kind === 'rename' && <RenameTagDialog tag={action.tag} onClose={close} onDone={done} />}
      {action?.kind === 'merge' && <MergeTagDialog tag={action.tag} onClose={close} onDone={done} />}
      {action?.kind === 'delete' && (
        <ConfirmDialog
          title={`Delete ${action.tag.name}?`}
          confirmLabel="Delete tag"
          busyLabel="Deleting…"
          busy={del.isPending}
          error={dialogErr}
          onConfirm={() => void remove(action.tag)}
          onClose={close}
        >
          {action.tag.postCount > 0
            ? `The tag is removed from ${posts(action.tag.postCount)}. The posts themselves are kept.`
            : 'No posts use this tag.'}{' '}
          This cannot be undone.
        </ConfirmDialog>
      )}
    </>
  );
}

function RenameTagDialog({
  tag,
  onClose,
  onDone,
}: {
  tag: BlogTagWithCount;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const id = useId();
  const update = useUpdateBlogTag();
  const [name, setName] = useState(tag.name);
  const [slug, setSlug] = useState(tag.slug);
  const [err, setErr] = useState('');
  const [slugErr, setSlugErr] = useState('');
  const busy = update.isPending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setSlugErr('');
    const n = name.trim();
    const s = slugify(slug);
    const slugProblem = checkSlug(s);
    if (slugProblem) return setSlugErr(slugProblem);
    try {
      // The slug is only sent when it was changed: it is part of the tag's address.
      await update.mutateAsync({ id: tag.id, body: { name: n, ...(s && s !== tag.slug ? { slug: s } : {}) } });
      onDone(`Saved “${n}”.`);
    } catch (e2) {
      setErr(
        errorStatus(e2) === 409
          ? `Another tag already uses that name or slug. To combine the two, use Merge instead. ${errorText(e2)}`
          : errorText(e2),
      );
    }
  }

  return (
    <Dialog title={`Rename ${tag.name}`} onClose={onClose} busy={busy}>
      <form onSubmit={submit}>
        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}
        <div className="field">
          <label htmlFor={`${id}-name`}>Name</label>
          <input
            id={`${id}-name`}
            className="input"
            autoFocus
            {...requiredText}
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="field" data-error={slugErr || undefined}>
          <label htmlFor={`${id}-slug`}>Slug</label>
          <input
            id={`${id}-slug`}
            className="input"
            {...fieldAttrs.slug}
            autoComplete="off"
            required
            value={slug}
            aria-describedby={`${id}-slug-hint`}
            aria-invalid={slugErr ? true : undefined}
            onChange={(e) => {
              setSlugErr('');
              setSlug(slugify(e.target.value, true));
            }}
            onBlur={() => setSlug(slugify(slug))}
          />
          <span className="field-hint" id={`${id}-slug-hint`}>
            Lowercase letters, numbers and hyphens. Renaming does not change the slug unless you edit it here.
          </span>
        </div>
        <div className="inv-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save tag'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function MergeTagDialog({
  tag,
  onClose,
  onDone,
}: {
  tag: BlogTagWithCount;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const id = useId();
  // Every tag, not just the ones the list's search is showing.
  const { data: all = [], isLoading } = useBlogTags('');
  const merge = useMergeBlogTag();
  const [intoId, setIntoId] = useState('');
  const [err, setErr] = useState('');
  const busy = merge.isPending;
  const others = all.filter((t) => t.id !== tag.id).sort((a, b) => a.name.localeCompare(b.name));
  const into = others.find((t) => t.id === intoId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!into) return;
    setErr('');
    try {
      await merge.mutateAsync({ id: tag.id, intoId: into.id });
      onDone(`Merged “${tag.name}” into “${into.name}”.`);
    } catch (e2) {
      setErr(errorText(e2));
    }
  }

  return (
    <Dialog title={`Merge ${tag.name} into another tag`} onClose={onClose} busy={busy}>
      <form onSubmit={submit}>
        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}
        <p className="blog-dialog-text">
          {tag.postCount > 0 ? `The ${posts(tag.postCount)} tagged` : 'Any posts tagged'} “{tag.name}” get the tag
          you choose instead, and “{tag.name}” is deleted. This cannot be undone.
        </p>
        <div className="field">
          <label htmlFor={`${id}-into`}>Merge into</label>
          <select
            id={`${id}-into`}
            required
            autoFocus
            value={intoId}
            disabled={isLoading || others.length === 0}
            onChange={(e) => setIntoId(e.target.value)}
          >
            <option value="">
              {isLoading ? 'Loading tags…' : others.length === 0 ? 'There is no other tag' : 'Choose a tag…'}
            </option>
            {others.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({posts(t.postCount)})
              </option>
            ))}
          </select>
        </div>
        <div className="inv-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy || !into}>
            {busy ? 'Merging…' : 'Merge tags'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
