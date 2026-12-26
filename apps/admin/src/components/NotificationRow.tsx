import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AdminNotification, ActivityType } from '../lib/api';
import { useMarkNotificationsRead } from '../lib/queries';
import { keepMeridiem } from './inventory/format';

/**
 * One line of the activity feed, shared by the bell dropdown and the Notifications page so the
 * two can never drift into describing the same event differently.
 */

const icon = (path: ReactNode) => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {path}
  </svg>
);

export const TYPE_META: Record<ActivityType, { label: string; icon: ReactNode }> = {
  order_placed: {
    label: 'Orders',
    icon: icon(
      <>
        <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" />
        <path d="M3 6h18" />
        <path d="M16 10a4 4 0 0 1-8 0" />
      </>,
    ),
  },
  order_cancelled: {
    label: 'Cancellations',
    icon: icon(
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m15 9-6 6M9 9l6 6" />
      </>,
    ),
  },
  return_requested: {
    label: 'Returns',
    icon: icon(
      <>
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
        <path d="M3 3v5h5" />
      </>,
    ),
  },
  review_submitted: {
    label: 'Reviews',
    icon: icon(
      <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6-5.4-2.8-5.4 2.8 1-6L3.2 9.4l6.1-.9Z" />,
    ),
  },
  customer_signup: {
    label: 'Customers',
    icon: icon(
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M19 8v6M22 11h-6" />
      </>,
    ),
  },
  newsletter_signup: {
    label: 'Newsletter',
    icon: icon(
      <>
        <rect x="2" y="4" width="20" height="16" rx="2" />
        <path d="m2 7 10 6 10-6" />
      </>,
    ),
  },
  message_failed: {
    label: 'Delivery failures',
    icon: icon(
      <>
        <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
        <path d="M12 9v4M12 17h.01" />
      </>,
    ),
  },
  appointment_requested: {
    label: 'Appointments',
    icon: icon(
      <>
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
        <path d="m9 16 2 2 4-4" />
      </>,
    ),
  },
};

/** Events that report something going wrong, whoever is or isn't expected to act on them. */
const ALWAYS_DANGER: ActivityType[] = ['order_cancelled', 'message_failed'];

/**
 * Icon tone is a state, not a category: amber (`--warning`) means this one is still open (an
 * order to pack, a review awaiting moderation, a return nobody has decided on), red means it went
 * wrong, grey means it is only history. Colouring by type instead would give all seven a hue of their own
 * and turn the feed into decoration — you could no longer see what still wants you.
 */
function toneOf(n: AdminNotification): 'attention' | 'danger' | 'neutral' {
  if (ALWAYS_DANGER.includes(n.type)) return 'danger';
  return n.attention ? 'attention' : 'neutral';
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Short, glanceable age. The exact timestamp stays available as a tooltip. */
export function relativeTime(iso: string, now = Date.now()): string {
  const then = new Date(iso).getTime();
  const ms = now - then;
  if (ms < MINUTE) return 'Just now';
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m ago`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)}h ago`;
  if (ms < 7 * DAY) return `${Math.floor(ms / DAY)}d ago`;
  const d = new Date(then);
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    // Only disambiguate the year once it actually differs — "12 Aug 2026" all year is noise.
    year: d.getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric',
  });
}

export function fullTimestamp(iso: string): string {
  return keepMeridiem(new Date(iso).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }));
}

export default function NotificationRow({
  n,
  onNavigate,
}: {
  n: AdminNotification;
  /** Lets the bell close itself when a row sends the user somewhere. */
  onNavigate?: () => void;
}) {
  const meta = TYPE_META[n.type];
  const markRead = useMarkNotificationsRead();
  const nav = useNavigate();

  const open = () => {
    if (!n.read) markRead.mutate([n.key]);
    onNavigate?.();
    if (n.href) nav(n.href);
  };

  // A row with nowhere to go is still worth marking read, so everything stays a button —
  // but only the ones that navigate advertise themselves as clickable.
  return (
    <button
      type="button"
      className={`feed-item ${n.read ? '' : 'unread'} ${n.href ? 'linked' : ''}`}
      onClick={open}
      title={fullTimestamp(n.at)}
    >
      <span className={`feed-ico ${toneOf(n)}`}>{meta.icon}</span>
      <span className="feed-body">
        <span className="feed-title">{n.title}</span>
        {n.body && <span className="feed-sub">{n.body}</span>}
      </span>
      <span className="feed-side">
        {!n.read && <span className="sr-only">Unread. </span>}
        <span className="feed-time">{relativeTime(n.at)}</span>
        <span className="feed-dot" aria-hidden="true" />
      </span>
    </button>
  );
}
