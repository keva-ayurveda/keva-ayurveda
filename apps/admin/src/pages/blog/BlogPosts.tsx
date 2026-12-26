import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Newspaper, Plus, Search, SearchX } from 'lucide-react';
import { useBlogCategories, useBlogPosts, type BlogPostStatus } from '../../lib/blog-api';
import { onRowControl } from '../../lib/rows';
import { TableCardSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import BlogTabs from '../../components/blog/BlogTabs';
import { useDebounced } from './useDebounced';

const PER_PAGE = 20;
/** The longest search text worth sending. */
const SEARCH_MAX = 80;
const HEADERS = ['Title', 'Category', 'Status', 'Published'];

const formatDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';

export default function BlogPosts() {
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<BlogPostStatus | ''>('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const search = useDebounced(q.trim());

  const { data: categories = [] } = useBlogCategories();
  const { data, isLoading, isPlaceholderData, error, refetch } = useBlogPosts({
    page,
    perPage: PER_PAGE,
    q: search,
    status,
    category,
  });

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, data?.pageCount ?? 1);
  const filtered = !!search || !!status || !!category;

  // The last page can empty out (a delete elsewhere): step back to the last page that exists.
  const lastPage = data && !isPlaceholderData ? pageCount : null;
  useEffect(() => {
    if (lastPage !== null && page > lastPage) setPage(lastPage);
  }, [lastPage, page]);

  // Any filter change starts again from the first page.
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const clear = () =>
    filter(() => {
      setQ('');
      setStatus('');
      setCategory('');
    });

  const newPost = (label: string) => (
    <Link className="btn btn-primary" to="/blog/new">
      <Plus size={16} aria-hidden="true" />
      {label}
    </Link>
  );

  return (
    <>
      <div className="topbar">
        <h1>
          Blog
          {!isLoading && !filtered && total > 0 && <span className="topbar-count">{total}</span>}
        </h1>
        <div className="topbar-actions">
          <BlogTabs />
          {newPost('New post')}
        </div>
      </div>
      {error && (
        <div className="err" role="alert">
          <span>Posts could not be loaded. {String(error)}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
      {isLoading ? (
        <TableCardSkeleton headers={HEADERS} rows={8} />
      ) : !data ? null : total === 0 && !filtered ? (
        <EmptyState card icon={Newspaper} title="No posts yet" action={newPost('Write your first post')}>
          Posts stay drafts until you publish them. Published posts appear on the storefront blog.
        </EmptyState>
      ) : (
        <div className="card">
          <div className="card-toolbar">
            <label className="search-field">
              <Search size={15} aria-hidden="true" />
              <input
                className="input"
                type="search"
                aria-label="Search posts"
                placeholder="Search posts"
                maxLength={SEARCH_MAX}
                value={q}
                onChange={(e) => filter(() => setQ(e.target.value))}
              />
            </label>
            <select
              className="blog-filter"
              aria-label="Filter by status"
              value={status}
              onChange={(e) => filter(() => setStatus(e.target.value as BlogPostStatus | ''))}
            >
              <option value="">All statuses</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
            </select>
            <select
              className="blog-filter"
              aria-label="Filter by category"
              value={category}
              onChange={(e) => filter(() => setCategory(e.target.value))}
            >
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {items.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title="No posts match"
              action={
                <button type="button" className="btn" onClick={clear}>
                  Clear filters
                </button>
              }
            >
              Try another search, or show every status and category.
            </EmptyState>
          ) : (
            <div className="table-scroll" aria-busy={isPlaceholderData}>
              <table>
                <thead>
                  <tr>
                    <th>Title</th>
                    <th>Category</th>
                    <th>Status</th>
                    <th>Published</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((p) => (
                    <tr
                      key={p.id}
                      className="row-link"
                      onClick={(e) => {
                        if (!onRowControl(e)) nav(`/blog/${p.id}`);
                      }}
                    >
                      <td>
                        <Link className="row-title" to={`/blog/${p.id}`}>
                          {p.title || 'Untitled'}
                        </Link>
                        <div className="muted">/blog/{p.slug}</div>
                      </td>
                      <td>{p.primaryCategory?.name ?? <span className="muted">—</span>}</td>
                      <td>
                        <span className={`badge ${p.status === 'published' ? 'active' : 'draft'}`}>{p.status}</span>
                      </td>
                      <td className="tabular">{formatDate(p.publishedAt) || <span className="muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {items.length > 0 && (
            <div className="table-foot blog-pager">
              <span aria-live="polite">
                Page {data.page} of {pageCount} · {total} post{total === 1 ? '' : 's'}
              </span>
              {pageCount > 1 && (
                <div className="blog-pager-btns">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={page <= 1 || isPlaceholderData}
                    onClick={() => setPage((n) => Math.max(1, n - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={page >= pageCount || isPlaceholderData}
                    onClick={() => setPage((n) => n + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
