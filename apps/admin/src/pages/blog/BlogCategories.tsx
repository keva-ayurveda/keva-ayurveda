import { useId, useState } from 'react';
import { ArrowDown, ArrowUp, FolderTree, Pencil, Plus, Trash } from 'lucide-react';
import { checkSlug } from '@store/core';
import { fieldAttrs, requiredText } from '../../lib/field-attrs';
import {
  errorStatus,
  errorText,
  slugify,
  useBlogCategories,
  useCreateBlogCategory,
  useDeleteBlogCategory,
  useReorderBlogCategories,
  useUpdateBlogCategory,
  type BlogCategoryWithCount,
} from '../../lib/blog-api';
import { TableCardSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import BlogTabs from '../../components/blog/BlogTabs';
import { Dialog } from '../../components/blog/BlogDialog';

const HEADERS = ['Category', 'Slug', 'Posts', 'Order', ''];
const posts = (n: number) => `${n} post${n === 1 ? '' : 's'}`;

export default function BlogCategories() {
  const { data, isLoading, error, refetch } = useBlogCategories();
  const reorder = useReorderBlogCategories();
  const [editing, setEditing] = useState<BlogCategoryWithCount | 'new' | null>(null);
  const [deleting, setDeleting] = useState<BlogCategoryWithCount | null>(null);
  const [ok, setOk] = useState('');
  const [err, setErr] = useState('');

  // Shown in position order whatever order the API answered in.
  const items = [...(data ?? [])].sort((a, b) => a.position - b.position);

  async function move(index: number, by: -1 | 1) {
    const target = index + by;
    if (target < 0 || target >= items.length || reorder.isPending) return;
    const next = items.slice();
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved!);
    // Positions become 0..n-1 in the new order; only the rows whose number changed are saved.
    const changes = next.map((c, i) => ({ id: c.id, position: i, was: c.position })).filter((c) => c.position !== c.was);
    setOk('');
    setErr('');
    try {
      await reorder.mutateAsync(changes.map(({ id, position }) => ({ id, position })));
      setOk(`Moved “${moved!.name}” ${by < 0 ? 'up' : 'down'}.`);
    } catch (e) {
      setErr(`The order was not saved. ${errorText(e)}`);
    }
  }

  const add = (label: string) => (
    <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
      <Plus size={16} aria-hidden="true" />
      {label}
    </button>
  );

  return (
    <>
      <div className="topbar">
        <h1>
          Blog
          {!isLoading && items.length > 0 && (
            <span className="topbar-count">
              {items.length} {items.length === 1 ? 'category' : 'categories'}
            </span>
          )}
        </h1>
        <div className="topbar-actions">
          <BlogTabs />
          {add('New category')}
        </div>
      </div>
      {error && (
        <div className="err" role="alert">
          <span>Categories could not be loaded. {String(error)}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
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
      {isLoading ? (
        <TableCardSkeleton headers={HEADERS} rows={5} />
      ) : !data ? null : items.length === 0 ? (
        <EmptyState card icon={FolderTree} title="No categories yet" action={add('Add your first category')}>
          Categories group posts by subject. A post can sit in several, with one marked as its primary.
        </EmptyState>
      ) : (
        <div className="card">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Slug</th>
                  <th className="num">Posts</th>
                  <th>Order</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {items.map((c, i) => (
                  <tr key={c.id}>
                    <td>
                      <b>{c.name}</b>
                      {c.description && <div className="muted">{c.description}</div>}
                    </td>
                    <td className="muted">{c.slug}</td>
                    <td className="num">{c.postCount}</td>
                    <td>
                      <div className="blog-order">
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={i === 0 || reorder.isPending}
                          onClick={() => void move(i, -1)}
                          aria-label={`Move ${c.name} up`}
                          title="Move up"
                        >
                          <ArrowUp size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          disabled={i === items.length - 1 || reorder.isPending}
                          onClick={() => void move(i, 1)}
                          aria-label={`Move ${c.name} down`}
                          title="Move down"
                        >
                          <ArrowDown size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => setEditing(c)}
                          aria-label={`Edit ${c.name}`}
                          title="Edit"
                        >
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          onClick={() => setDeleting(c)}
                          aria-label={`Delete ${c.name}`}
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
        </div>
      )}

      {editing && (
        <CategoryDialog
          category={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onDone={(message) => {
            setEditing(null);
            setErr('');
            setOk(message);
          }}
        />
      )}
      {deleting && (
        <DeleteCategoryDialog
          category={deleting}
          others={items.filter((c) => c.id !== deleting.id)}
          onClose={() => setDeleting(null)}
          onDone={(message) => {
            setDeleting(null);
            setErr('');
            setOk(message);
          }}
        />
      )}
    </>
  );
}

function CategoryDialog({
  category,
  onClose,
  onDone,
}: {
  category: BlogCategoryWithCount | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const id = useId();
  const create = useCreateBlogCategory();
  const update = useUpdateBlogCategory();
  const [name, setName] = useState(category?.name ?? '');
  const [slug, setSlug] = useState(category?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(!!category);
  const [description, setDescription] = useState(category?.description ?? '');
  const [err, setErr] = useState('');
  const [slugErr, setSlugErr] = useState('');
  const busy = create.isPending || update.isPending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setSlugErr('');
    const n = name.trim();
    const s = slugify(slug);
    // A new category may leave the slug blank (it is made from the name); an edit may not.
    const slugProblem = checkSlug(s, { required: !!category });
    if (slugProblem) return setSlugErr(slugProblem);
    try {
      if (category) {
        await update.mutateAsync({
          id: category.id,
          // The slug is only sent when it was changed: it is part of the category's URL.
          body: { name: n, description: description.trim(), ...(s && s !== category.slug ? { slug: s } : {}) },
        });
        onDone(`Saved “${n}”.`);
      } else {
        const d = description.trim();
        await create.mutateAsync({ name: n, ...(s ? { slug: s } : {}), ...(d ? { description: d } : {}) });
        onDone(`Added “${n}”.`);
      }
    } catch (e2) {
      setErr(errorStatus(e2) === 409 ? `That name or slug is already in use. ${errorText(e2)}` : errorText(e2));
    }
  }

  return (
    <Dialog title={category ? `Edit ${category.name}` : 'New category'} onClose={onClose} busy={busy}>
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
            onChange={(e) => {
              setName(e.target.value);
              if (!slugTouched) setSlug(slugify(e.target.value));
            }}
          />
        </div>
        <div className="field" data-error={slugErr || undefined}>
          <label htmlFor={`${id}-slug`}>Slug</label>
          <input
            id={`${id}-slug`}
            className="input"
            {...fieldAttrs.slug}
            autoComplete="off"
            required={!!category}
            value={slug}
            aria-describedby={`${id}-slug-hint`}
            aria-invalid={slugErr ? true : undefined}
            onChange={(e) => {
              setSlugTouched(true);
              setSlugErr('');
              setSlug(slugify(e.target.value, true));
            }}
            onBlur={() => setSlug(slugify(slug))}
          />
          <span className="field-hint" id={`${id}-slug-hint`}>
            {category
              ? 'Lowercase letters, numbers and hyphens. Changing it changes the category’s address.'
              : 'Lowercase letters, numbers and hyphens. Leave blank to make it from the name.'}
          </span>
        </div>
        <div className="field">
          <label htmlFor={`${id}-desc`}>Description</label>
          <textarea id={`${id}-desc`} rows={3} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="inv-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : category ? 'Save category' : 'Add category'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function DeleteCategoryDialog({
  category,
  others,
  onClose,
  onDone,
}: {
  category: BlogCategoryWithCount;
  others: BlogCategoryWithCount[];
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const id = useId();
  const del = useDeleteBlogCategory();
  // Posts still use the category: known up front from the count, or learnt from the API's 409.
  const [inUse, setInUse] = useState(category.postCount > 0);
  const [reassignTo, setReassignTo] = useState('');
  const [err, setErr] = useState('');
  const busy = del.isPending;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    try {
      await del.mutateAsync({ id: category.id, reassignTo: inUse ? reassignTo : undefined });
      const to = others.find((c) => c.id === reassignTo);
      onDone(inUse && to ? `Deleted “${category.name}”. Its posts moved to “${to.name}”.` : `Deleted “${category.name}”.`);
    } catch (e2) {
      if (errorStatus(e2) === 409 && !inUse) {
        // Not an error to show: the dialog now asks where the posts should go.
        setInUse(true);
        return;
      }
      setErr(errorText(e2));
    }
  }

  return (
    <Dialog title={`Delete ${category.name}?`} onClose={onClose} busy={busy}>
      <form onSubmit={submit}>
        {err && (
          <div className="err" role="alert">
            {err}
          </div>
        )}
        {!inUse ? (
          <p className="blog-dialog-text">No posts use this category. This cannot be undone.</p>
        ) : others.length === 0 ? (
          <p className="blog-dialog-text" role="status">
            Posts still use this category and there is no other category to move them to. Add another category
            first, then delete this one.
          </p>
        ) : (
          <>
            <p className="blog-dialog-text" role="status">
              {category.postCount > 0 ? posts(category.postCount) : 'Posts'} still use this category. Choose the
              category they move to, then delete this one. This cannot be undone.
            </p>
            <div className="field">
              <label htmlFor={`${id}-to`}>Move posts to</label>
              <select
                id={`${id}-to`}
                required
                autoFocus
                value={reassignTo}
                onChange={(e) => setReassignTo(e.target.value)}
              >
                <option value="">Choose a category…</option>
                {others.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
        <div className="inv-dialog-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-danger" disabled={busy || (inUse && others.length === 0)}>
            {busy ? 'Deleting…' : inUse ? 'Move posts and delete' : 'Delete category'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
