import { Link } from 'react-router-dom';
import { Flower2, Plus } from 'lucide-react';
import { rupees, useYogaCourses, yogaError, type CourseStatus } from '../../lib/yoga-api';
import { useAuth } from '../../lib/auth';
import { TableCardSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import YogaTabs from './YogaTabs';

const HEADERS = ['Course', 'Category', 'Status', 'Price', 'Aureva course ID', 'Paid'];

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
                  <th key={h}>{h}</th>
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
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
