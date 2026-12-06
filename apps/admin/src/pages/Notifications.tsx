import { useMemo, useState } from 'react';
import { Bell, CalendarCheck, Receipt, Star, TriangleExclamationPoint, Undo2, Users, type LucideIcon } from 'lucide-react';
import type { ActivityType, AdminNotification } from '../lib/api';
import { useBellFeed, useMarkAllNotificationsRead, useNotifications } from '../lib/queries';
import NotificationRow, { TYPE_META } from '../components/NotificationRow';
import { ListSkeleton } from '../components/Skeleton';

/**
 * Everything that has happened on the storefront, in one place — the "section" behind the bell.
 * The dropdown is for glancing; this is for catching up after a day off, so it goes deeper and
 * can be narrowed to one kind of event.
 */

const PAGE_LIMIT = 200;

interface Filter {
  label: string;
  icon: LucideIcon;
  /** Empty means "no type filter" — the server treats an absent list as everything. */
  types: ActivityType[];
}

const ALL: Filter = { label: 'All', icon: Bell, types: [] };

const FILTERS: Filter[] = [
  ALL,
  { label: 'Orders', icon: Receipt, types: ['order_placed', 'order_cancelled'] },
  { label: 'Returns', icon: Undo2, types: ['return_requested'] },
  { label: 'Consultations', icon: CalendarCheck, types: ['consultation_requested'] },
  { label: 'Reviews', icon: Star, types: ['review_submitted'] },
  { label: 'Customers', icon: Users, types: ['customer_signup', 'newsletter_signup'] },
  { label: 'Issues', icon: TriangleExclamationPoint, types: ['message_failed'] },
];

/** Day headings, so a long list reads as a diary rather than one undifferentiated column. */
function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return d.toLocaleDateString('en-IN', { weekday: 'long' });
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

function groupByDay(items: AdminNotification[]): { day: string; items: AdminNotification[] }[] {
  const groups: { day: string; items: AdminNotification[] }[] = [];
  for (const n of items) {
    const day = dayLabel(n.at);
    const last = groups[groups.length - 1];
    if (last?.day === day) last.items.push(n);
    else groups.push({ day, items: [n] });
  }
  return groups;
}

export default function Notifications() {
  const [active, setActive] = useState<Filter>(ALL);

  const { data, isLoading, error } = useNotifications(`page:${active.label}`, {
    limit: PAGE_LIMIT,
    types: active.types,
  });
  const markAll = useMarkAllNotificationsRead();

  const items = useMemo(() => data?.items ?? [], [data]);
  const groups = useMemo(() => groupByDay(items), [items]);

  // Deliberately not `data.unread`: under a filter that counts only this type, while the button
  // below clears every type. Showing the filtered number there would understate what it does.
  const unread = useBellFeed().data?.unread ?? 0;

  return (
    <>
      <div className="topbar">
        <h1>Notifications</h1>
        <button
          className="btn"
          disabled={unread === 0 || markAll.isPending}
          onClick={() => markAll.mutate()}
        >
          {unread > 0 ? `Mark all read (${unread})` : 'All caught up'}
        </button>
      </div>

      <div className="filters" role="group" aria-label="Filter activity" style={{ marginBottom: 16 }}>
        {FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            className={`btn ${f.label === active.label ? 'btn-primary' : 'btn-ghost'}`}
            aria-pressed={f.label === active.label}
            onClick={() => setActive(f)}
          >
            <f.icon size={14} aria-hidden="true" />
            {f.label}
          </button>
        ))}
      </div>

      {isLoading && <ListSkeleton rows={8} />}

      {error && !isLoading && (
        <div className="card" style={{ padding: 20 }}>
          <p className="muted" style={{ margin: 0 }}>
            Could not load activity. Refresh to try again.
          </p>
        </div>
      )}

      {!isLoading && !error && items.length === 0 && (
        <div className="card feed-blank">
          <span className="feed-blank-ico">{TYPE_META.order_placed.icon}</span>
          <p>
            {active.types.length
              ? `No ${active.label.toLowerCase()} activity yet.`
              : 'Nothing has happened on the storefront yet.'}
          </p>
          <p className="muted">
            New orders, return requests, reviews and customer sign-ups all land here.
          </p>
        </div>
      )}

      {groups.map((g) => (
        <section key={g.day} className="feed-day">
          <h2 className="feed-daylabel">{g.day}</h2>
          <div className="card feed-group">
            {g.items.map((n) => (
              <NotificationRow key={n.key} n={n} />
            ))}
          </div>
        </section>
      ))}

      {items.length >= PAGE_LIMIT && (
        <p className="muted" style={{ marginTop: 16, fontSize: 12.5 }}>
          Showing the most recent {PAGE_LIMIT} events.
        </p>
      )}
    </>
  );
}
