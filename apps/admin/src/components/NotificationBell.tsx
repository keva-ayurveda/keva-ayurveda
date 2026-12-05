import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useBellFeed, useMarkAllNotificationsRead } from '../lib/queries';
import NotificationRow from './NotificationRow';

const BellIcon = (
  <svg
    width="19"
    height="19"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M18 8a6 6 0 1 0-12 0c0 6-3 7-3 7h18s-3-1-3-7" />
    <path d="M13.7 21a2 2 0 0 1-3.4 0" />
  </svg>
);

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const { data, isLoading, error } = useBellFeed();
  const markAll = useMarkAllNotificationsRead();

  const items = data?.items ?? [];
  const unread = data?.unread ?? 0;

  // Escape closes and hands focus back, so the bell stays usable from the keyboard alone.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  /**
   * Dismiss on any interaction outside the widget.
   *
   * Two listeners rather than an overlay element: the app bar sets `backdrop-filter`, which makes
   * it a containing block for `position: fixed`, so a full-screen scrim rendered inside the panel
   * would be clipped to the bar instead of covering the viewport. `focusin` catches tabbing out,
   * which `mousedown` alone would miss.
   */
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);

  return (
    <div className="bell" ref={wrapRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`bell-trigger ${open ? 'on' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        onClick={() => setOpen((o) => !o)}
      >
        {BellIcon}
        {unread > 0 && (
          // Keyed on the count so the pop animation replays when new activity arrives, rather
          // than the number silently ticking up in the corner of someone's eye.
          <span key={unread} className="bell-badge" aria-hidden="true">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div className="bell-panel" role="dialog" aria-label="Notifications">
          <div className="bell-head">
            <span className="bell-heading">
              Notifications
              {unread > 0 && <span className="bell-count">{unread} unread</span>}
            </span>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={unread === 0 || markAll.isPending}
              onClick={() => markAll.mutate()}
            >
              Mark all read
            </button>
          </div>

          <div className="bell-list">
            {isLoading && <p className="bell-empty">Loading…</p>}

            {error && !isLoading && (
              <p className="bell-empty">Could not load activity. It will retry shortly.</p>
            )}

            {!isLoading && !error && items.length === 0 && (
              <p className="bell-empty">
                Nothing yet. Orders, returns, reviews and sign-ups will show up here.
              </p>
            )}

            {items.map((n) => (
              <NotificationRow key={n.key} n={n} onNavigate={() => setOpen(false)} />
            ))}
          </div>

          <div className="bell-foot">
            <Link to="/notifications" onClick={() => setOpen(false)}>
              View all activity
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
