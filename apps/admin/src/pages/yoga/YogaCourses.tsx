import { Link } from 'react-router-dom';
import { Flower2, Plus } from 'lucide-react';
import { rupees, useYogaCoursePrices, useYogaCourses, type CourseStatus, type YogaPriceOption } from '../../lib/yoga-api';
import { useAuth } from '../../lib/auth';
import { TableCardSkeleton } from '../../components/Skeleton';
import EmptyState from '../../components/EmptyState';
import YogaTabs from './YogaTabs';

const HEADERS = ['Course', 'Category', 'Status', 'Lessons ready', 'Price'];

export const COURSE_STATUS_LABEL: Record<CourseStatus, string> = {
  live: 'Live',
  coming_soon: 'Coming soon',
  hidden: 'Hidden',
};
const STATUS_BADGE: Record<CourseStatus, string> = { live: 'active', coming_soon: 'draft', hidden: 'archived' };

/** The cheapest active option as a per-month price: amount / access days * 30. */
function priceText(options: YogaPriceOption[] | undefined): string {
  if (!options) return '…';
  const active = options.filter((o) => o.isActive);
  if (active.length === 0) return 'No active price';
  const perMonth = Math.min(...active.map((o) => (o.amount / o.accessDays) * 30));
  const base = `${rupees(Math.round(perMonth))} per month`;
  return active.length > 1 ? `from ${base} (${active.length} options)` : base;
}

export default function YogaCourses() {
  const { role } = useAuth();
  const canManage = role === 'owner' || role === 'manager';
  const { data, isLoading, error, refetch } = useYogaCourses();
  const items = data ?? [];
  const prices = useYogaCoursePrices(items.map((c) => c.id));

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
          <span>Courses could not be loaded. {String(error)}</span>
          <button type="button" className="btn btn-sm err-action" onClick={() => void refetch()}>
            Try again
          </button>
        </div>
      )}
      {!canManage && !isLoading && (
        <p className="yoga-note">You can view courses. Owners and managers can change them.</p>
      )}
      {isLoading ? (
        <TableCardSkeleton headers={HEADERS} rows={6} />
      ) : !data ? null : items.length === 0 ? (
        <EmptyState card icon={Flower2} title="No courses yet" action={add('Add the first course')}>
          Courses hold the lessons and the price options customers buy.
        </EmptyState>
      ) : (
        <div className="card">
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
                  <td>
                    {c.readyLessonCount} of {c.lessonCount}
                    {c.lengthDays ? <div className="muted">{c.lengthDays} days planned</div> : null}
                  </td>
                  <td>{priceText(prices.get(c.id))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
