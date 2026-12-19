import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Flower2, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  rupees,
  useDeleteYogaCourse,
  useYogaCourses,
  yogaError,
  type CourseStatus,
  type YogaCourseRow,
} from '../../lib/yoga-api';
import { useAuth } from '../../lib/auth';
import { TableCardSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import YogaTabs from './YogaTabs';
import { ConfirmDialog } from './YogaDialogs';

const HEADERS = ['Course', 'Category', 'Status', 'Price', 'Aureva course ID', 'Enrolled', 'Actions'];

export const COURSE_STATUS_LABEL: Record<CourseStatus, string> = {
  live: 'Live',
  coming_soon: 'Coming soon',
  hidden: 'Hidden',
};
const STATUS_BADGE: Record<CourseStatus, string> = { live: 'active', coming_soon: 'draft', hidden: 'archived' };

export default function YogaCourses() {
  const { role } = useAuth();
  const canManage = role === 'owner' || role === 'manager';
  const { data, isLoading, error, refetch } = useYogaCourses();
  const items = data ?? [];
  const remove = useDeleteYogaCourse();
  const [deleting, setDeleting] = useState<YogaCourseRow | null>(null);
  const closeDelete = () => {
    setDeleting(null);
    remove.reset();
  };

  const add = (label: string) =>
    canManage ? (
      <Link className="btn btn-primary" to="/yoga/courses/new">
        <Plus size={16} aria-hidden="true" />
        {label}
      </Link>
    ) : null;

  return (
    <>
      <div className="topbar">
        <h1>
          Yoga
          {!isLoading && items.length > 0 && (
            <span className="topbar-count">
              {items.length} {items.length === 1 ? 'course' : 'courses'}
            </span>
          )}
        </h1>
        <div className="topbar-actions">
          <YogaTabs />
          {add('New course')}
        </div>
      </div>
      {error && (
        <div className="err" role="alert">
          <span>Courses could not be loaded. {yogaError(error).message}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
      {role !== null && !canManage && !isLoading && (
        <p className="yoga-note">You can view courses. Owners and managers can change them.</p>
      )}
      {isLoading ? (
        <TableCardSkeleton headers={HEADERS} rows={6} />
      ) : !data ? null : items.length === 0 ? (
        <EmptyState card icon={Flower2} title="No courses yet" action={add('Add the first course')}>
          Courses are what customers buy. Each has a price and the ID Aureva Yoga uses for it.
        </EmptyState>
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                {HEADERS.map((h) => (
                  <th
                    key={h}
                    title={h === 'Enrolled' ? 'People who have paid for this course and not been cancelled' : undefined}
                    style={h === 'Actions' ? { textAlign: 'right' } : undefined}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link to={`/yoga/courses/${c.id}`}>
                      <b>{c.title}</b>
                    </Link>
                    <div className="muted">{c.slug}</div>
                  </td>
                  <td className="muted">{c.categoryName}</td>
                  <td>
                    <span className={`badge ${STATUS_BADGE[c.status]}`}>{COURSE_STATUS_LABEL[c.status]}</span>
                  </td>
                  <td>{c.price != null ? rupees(c.price) : <span className="muted">Not priced</span>}</td>
                  <td>{c.aurevaCourseId ? <code>{c.aurevaCourseId}</code> : <span className="muted">No ID</span>}</td>
                  <td>{c.paidCount}</td>
                  <td>
                    <div className="row-actions">
                      <Link
                        className="btn btn-ghost btn-sm"
                        to={`/yoga/courses/${c.id}`}
                        aria-label={`${canManage ? 'Edit' : 'View'} ${c.title}`}
                        title={canManage ? 'Edit' : 'View'}
                      >
                        <Pencil size={16} aria-hidden="true" />
                      </Link>
                      {canManage && (
                        <button
                          type="button"
                          className="btn btn-danger btn-ghost btn-sm"
                          aria-label={`Delete ${c.title}`}
                          title="Delete"
                          onClick={() => setDeleting(c)}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete ${deleting.title}?`}
          confirmLabel="Delete course"
          busy={remove.isPending}
          error={remove.error ? yogaError(remove.error).message : ''}
          confirmDisabled={deleting.paidCount > 0}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: closeDelete })}
          onClose={closeDelete}
        >
          {deleting.paidCount > 0 ? (
            <p>
              {deleting.paidCount} {deleting.paidCount === 1 ? 'person has' : 'people have'} paid for this course, so it
              cannot be deleted. Set its status to Hidden to take it off the site.
            </p>
          ) : (
            <p>
              The course and its page on the site are removed for good. To take it off the site and keep it here, set
              its status to Hidden instead.
            </p>
          )}
        </ConfirmDialog>
      )}
    </>
  );
}
