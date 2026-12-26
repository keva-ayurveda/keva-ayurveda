import { useState } from 'react';
import { CircleCheck, EyeOff, Inbox, MessageSquareDot, Star, type LucideIcon } from 'lucide-react';
import { checkText } from '@store/core';
import { fieldAttrs } from '../lib/field-attrs';
import {
  useDeleteReview,
  useReviewCounts,
  useReviews,
  useUpdateReview,
} from '../lib/queries';
import type { AdminReview, ReviewStatus } from '../lib/api';
import { TableCardSkeleton } from '../components/Skeleton';

const FILTERS: { label: string; q: string; icon: LucideIcon }[] = [
  { label: 'Needs action', q: 'pending', icon: MessageSquareDot },
  { label: 'Published', q: 'approved', icon: CircleCheck },
  { label: 'Rejected', q: 'rejected', icon: EyeOff },
  { label: 'All', q: 'all', icon: Inbox },
];

/** Shared badge palette: green = live on the storefront, amber = waiting, grey = hidden. */
function reviewBadge(status: ReviewStatus): string {
  if (status === 'approved') return 'active';
  if (status === 'rejected') return 'archived';
  return 'draft';
}

function Stars({ n }: { n: number }) {
  return (
    <span className="stars" title={`${n} out of 5`} role="img" aria-label={`${n} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, i) => (
        <Star key={i} size={14} aria-hidden="true" className={i < n ? 'on' : undefined} />
      ))}
    </span>
  );
}

function ReviewRow({ r }: { r: AdminReview }) {
  const update = useUpdateReview();
  const remove = useDeleteReview();
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState(r.staffReply ?? '');
  const [replyErr, setReplyErr] = useState('');
  const busy = update.isPending || remove.isPending;

  function saveReply() {
    // Blank clears the reply; otherwise the shared text rule (trimmed, within the API's 2000).
    const problem = checkText(reply, { required: false, max: 2000 });
    setReplyErr(problem ?? '');
    if (problem) return;
    update.mutate(
      { id: r.id, patch: { staffReply: reply.trim() || null } },
      { onSuccess: () => setReplying(false), onError: (e) => setReplyErr(String(e)) },
    );
  }

  return (
    <tr>
      <td>
        <b>{r.productTitle}</b>
        <div className="muted">{new Date(r.createdAt).toLocaleDateString('en-IN')}</div>
      </td>
      <td>
        <Stars n={r.rating} />
        {r.isVerifiedPurchase && (
          <div className="muted" style={{ fontSize: 11 }}>
            Verified buyer
          </div>
        )}
      </td>
      <td style={{ maxWidth: 420 }}>
        {r.title && <b>{r.title}</b>}
        {r.body && (
          <div style={{ whiteSpace: 'pre-line', lineHeight: 1.5 }}>{r.body}</div>
        )}
        {!r.title && !r.body && <span className="muted">Rating only</span>}

        {r.staffReply && !replying && (
          <div className="muted" style={{ marginTop: 8, fontStyle: 'italic' }}>
            Your reply: {r.staffReply}
          </div>
        )}

        {replying && (
          <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
            {/* A .field so the message renders under the box (admin.css reads data-error); its own margin is the grid gap. */}
            <div className="field" style={{ margin: 0 }} data-error={replyErr || undefined}>
              <textarea
                value={reply}
                rows={3}
                {...fieldAttrs.note}
                aria-label="Reply to this review"
                aria-invalid={replyErr ? true : undefined}
                placeholder="Reply publicly under this review…"
                onChange={(e) => {
                  setReply(e.target.value);
                  if (replyErr) setReplyErr('');
                }}
              />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-primary" disabled={busy} onClick={saveReply}>
                Save reply
              </button>
              <button className="btn btn-ghost" disabled={busy} onClick={() => setReplying(false)}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </td>
      <td>
        <div>{r.authorName ?? '—'}</div>
        <div className="muted" style={{ fontSize: 11 }}>
          {r.authorEmail ?? '—'}
        </div>
      </td>
      <td>
        <span className={`badge ${reviewBadge(r.status)}`}>{r.status}</span>
      </td>
      <td>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {r.status !== 'approved' && (
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={() => update.mutate({ id: r.id, patch: { status: 'approved' } })}
            >
              Approve
            </button>
          )}
          {r.status !== 'rejected' && (
            <button
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => update.mutate({ id: r.id, patch: { status: 'rejected' } })}
            >
              Reject
            </button>
          )}
          {!replying && (
            <button className="btn btn-ghost" disabled={busy} onClick={() => setReplying(true)}>
              {r.staffReply ? 'Edit reply' : 'Reply'}
            </button>
          )}
          <button
            className="btn btn-ghost"
            disabled={busy}
            onClick={() => {
              // Deleting is permanent and also drops the rating from the product average.
              if (confirm('Delete this review permanently?')) remove.mutate(r.id);
            }}
          >
            Delete
          </button>
        </div>
      </td>
    </tr>
  );
}

export default function Reviews() {
  const [filter, setFilter] = useState('pending');
  const { data: items = [], isLoading: loading, error } = useReviews(filter);
  const { data: counts } = useReviewCounts();

  return (
    <>
      <div className="topbar">
        <h1>Reviews</h1>
        <div className="filters" role="group" aria-label="Filter reviews">
          {FILTERS.map((f) => (
            <button
              key={f.label}
              type="button"
              className={`btn ${filter === f.q ? 'btn-primary' : 'btn-ghost'}`}
              aria-pressed={filter === f.q}
              onClick={() => setFilter(f.q)}
            >
              <f.icon size={14} aria-hidden="true" />
              {f.label}
              {f.q === 'pending' && !!counts?.pending && <span className="filter-count">{counts.pending}</span>}
            </button>
          ))}
        </div>
      </div>
      {error && <div className="err" role="alert">{String(error)}</div>}
      {loading ? (
        <TableCardSkeleton
          headers={['Product', 'Rating', 'Review', 'Customer', 'Status']}
          rows={6}
        />
      ) : items.length === 0 ? (
        <p className="muted">
          {filter === 'pending'
            ? 'Nothing waiting on you — reviews from verified buyers publish automatically.'
            : 'Nothing here.'}
        </p>
      ) : (
        <div className="card">
          <table>
            <thead>
              <tr>
                <th>Product</th>
                <th>Rating</th>
                <th>Review</th>
                <th>Customer</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((r) => (
                <ReviewRow key={r.id} r={r} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
