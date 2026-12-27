import { NavLink, useLocation } from 'react-router-dom';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import {
  BadgePercent,
  Bell,
  CalendarCheck,
  FileHeart,
  FileText,
  KeyRound,
  Layers,
  LayoutDashboard,
  LibraryBig,
  LogOut,
  MapPin,
  Menu,
  MessageCircleQuestion, // enquiries (client module, see FRANCHISE.md)
  Newspaper,
  Flower2, // yoga (client module, see YOGA.md)
  Package,
  PackagePlus,
  Receipt,
  Scale,
  Settings,
  Star,
  Store, // franchise (client module, see FRANCHISE.md)
  Undo2,
  UserCog,
  Users,
  Warehouse,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { APPOINTMENT_FLAGS, useBellFeed, useFeatureFlags } from '../lib/queries';
import GlobalSearch from './GlobalSearch';
import ChangePasswordModal from './ChangePasswordModal';
import NotificationBell from './NotificationBell';
import { BRAND_LOGO, BRAND_NAME } from '../lib/brand';
import type { AdminTabId } from '@store/core';

/** The store emblem: `public/brand-logo.svg`, replaced per client. */
function BrandMark() {
  return <img className="brand-mark" src={BRAND_LOGO} alt="" aria-hidden="true" />;
}

interface NavEntry {
  to: string;
  label: string;
  icon: LucideIcon;
  /**
   * The admin tab this entry belongs to (ADMIN_TABS in @store/core). Shown only when the member has
   * it in /v1/admin/me's `tabs`, which already accounts for their role. Children use their parent's.
   */
  tab: AdminTabId;
  /** Shown only while one of these feature flags is on (`feature_flags` table). */
  flags?: readonly string[];
  /** Pages under this one, listed beneath it while you are in that section. */
  children?: NavEntry[];
}

/**
 * The sidebar, in groups separated by space rather than headings: overview, catalogue, selling,
 * customers, store. Every entry carries an icon so the list stays scannable at a glance.
 */
const NAV: NavEntry[][] = [
  [
    {
      to: '/dashboard',
      label: 'Dashboard',
      icon: LayoutDashboard,
      tab: 'dashboard',
      children: [{ to: '/reconciliation', label: 'Reconciliation', icon: Scale, tab: 'dashboard' }],
    },
  ],
  [
    { to: '/', label: 'Products', icon: Package, tab: 'products' },
    { to: '/collections', label: 'Collections', icon: LibraryBig, tab: 'collections' },
    {
      to: '/inventory',
      label: 'Inventory',
      icon: Warehouse,
      tab: 'inventory',
      children: [
        { to: '/inventory/receive', label: 'Receive stock', icon: PackagePlus, tab: 'inventory' },
        { to: '/inventory/batches', label: 'Batches', icon: Layers, tab: 'inventory' },
        { to: '/inventory/locations', label: 'Locations', icon: MapPin, tab: 'inventory' },
      ],
    },
  ],
  [
    { to: '/orders', label: 'Orders', icon: Receipt, tab: 'orders' },
    { to: '/returns', label: 'Returns', icon: Undo2, tab: 'returns' },
    {
      to: '/appointments',
      label: 'Appointments',
      icon: CalendarCheck,
      tab: 'appointments',
      flags: APPOINTMENT_FLAGS,
      children: [
        { to: '/appointments/enquiries', label: 'Enquiries', icon: MessageCircleQuestion, tab: 'appointments' }, // enquiries (client module, see FRANCHISE.md)
        { to: '/appointments/franchise', label: 'Franchise enquiries', icon: Store, tab: 'appointments' }, // franchise (client module, see FRANCHISE.md)
      ],
    },
    { to: '/prescriptions', label: 'Prescriptions', icon: FileHeart, tab: 'prescriptions', flags: ['prescriptions'] },
  ],
  [
    { to: '/customers', label: 'Customers', icon: Users, tab: 'customers' },
    { to: '/reviews', label: 'Reviews', icon: Star, tab: 'reviews' },
    { to: '/discounts', label: 'Discounts', icon: BadgePercent, tab: 'discounts' },
  ],
  [
    { to: '/content', label: 'Content', icon: FileText, tab: 'content' },
    { to: '/blog', label: 'Blog', icon: Newspaper, tab: 'blog' },
    // yoga (client module, see YOGA.md)
    {
      to: '/yoga',
      label: 'Yoga',
      icon: Flower2,
      tab: 'yoga',
      flags: ['yoga_courses'],
      children: [
        { to: '/yoga/payments', label: 'Payments', icon: Receipt, tab: 'yoga' }, // yoga (client module, see YOGA.md)
      ],
    },
    { to: '/staff', label: 'Staff', icon: UserCog, tab: 'staff' },
    { to: '/settings', label: 'Settings', icon: Settings, tab: 'settings' },
  ],
];

/** ⌘K search covers these tabs; it is shown only to members with at least one of them. */
const SEARCH_TABS: readonly AdminTabId[] = ['products', 'collections', 'orders', 'customers'];

/** Is `path` this entry's own page, or a page beneath it? Products lives at `/` and `/products/*`. */
function inSection(entry: NavEntry, path: string): boolean {
  if (entry.to === '/') return path === '/' || path.startsWith('/products');
  return path === entry.to || path.startsWith(`${entry.to}/`);
}

export default function Layout({ children }: { children: ReactNode }) {
  const { session, tabs, signOut } = useAuth();
  const location = useLocation();
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  // Below the tablet breakpoint the sidebar becomes a drawer behind a menu button.
  const [navOpen, setNavOpen] = useState(false);
  // staleTime is 0 and refetchOnWindowFocus is on, so background revalidation is
  // constant. Surface it as a hairline rather than tearing the table down to
  // skeletons every time the window regains focus.
  const fetching = useIsFetching();
  const path = location.pathname;
  const email = session?.user.email ?? '';
  // Same query the bell polls, so the sidebar count costs no extra request.
  const unread = useBellFeed().data?.unread ?? 0;

  // Navigating from the drawer closes it.
  useEffect(() => setNavOpen(false), [path]);

  // --topbar-h on the pane: the real height of the page's sticky header (.topbar). The split view's record
  // panel sticks beneath it (.split-panel in admin.css), and headers differ per page: Appointments puts its
  // toolbar on a second line, others wrap on narrow panes. Pages render their own .topbar and some swap it as
  // data loads, so the header is looked up again whenever the pane's DOM changes.
  const paneRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    let bar: Element | null = null;
    const ro = new ResizeObserver((entries) => {
      const box = entries[0]?.borderBoxSize?.[0];
      const h = box ? box.blockSize : entries[0]?.target.getBoundingClientRect().height;
      if (h != null) pane.style.setProperty('--topbar-h', `${Math.round(h)}px`);
    });
    const attach = () => {
      const next = pane.querySelector('.topbar');
      if (next === bar) return;
      if (bar) ro.unobserve(bar);
      bar = next;
      if (bar) ro.observe(bar);
      else pane.style.setProperty('--topbar-h', '0px');
    };
    attach();
    const mo = new MutationObserver(attach);
    mo.observe(pane, { childList: true, subtree: true });
    return () => {
      mo.disconnect();
      ro.disconnect();
    };
  }, []);
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNavOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navOpen]);

  // Flag-gated entries stay hidden until the flags have loaded, and if they can't be read.
  const { data: flags } = useFeatureFlags();
  const flagOn = (keys: readonly string[]) => !!flags?.some((f) => keys.includes(f.key) && f.enabled);
  // Entries stay hidden until /v1/admin/me has said which tabs this member has.
  const visible = (e: NavEntry) => !!tabs?.includes(e.tab) && (!e.flags || flagOn(e.flags));

  function renderEntry(entry: NavEntry) {
    const Icon = entry.icon;
    const kids = (entry.children ?? []).filter(visible);
    const inKid = kids.some((k) => inSection(k, path));
    const here = inSection(entry, path) || inKid;
    // A parent stays highlighted on its own pages (a variant, an order) but hands the highlight
    // to a child entry while one of those is open.
    const selfActive = here && !inKid;
    return (
      <div className="side-entry" key={entry.to}>
        <NavLink
          to={entry.to}
          end={entry.to === '/'}
          className={() => `side-link${selfActive ? ' active' : ''}${here ? ' in-section' : ''}`}
          aria-current={selfActive ? 'page' : undefined}
        >
          <Icon size={17} aria-hidden="true" />
          <span className="side-label">{entry.label}</span>
        </NavLink>
        {here && kids.length > 0 && (
          <div className="side-sub">
            {kids.map((k) => {
              const KidIcon = k.icon;
              const on = inSection(k, path);
              return (
                <NavLink
                  key={k.to}
                  to={k.to}
                  className={() => `side-link side-link-sub${on ? ' active' : ''}`}
                  aria-current={on ? 'page' : undefined}
                >
                  <KidIcon size={15} aria-hidden="true" />
                  <span className="side-label">{k.label}</span>
                </NavLink>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={`app${navOpen ? ' nav-open' : ''}`}>
      {fetching > 0 && <div className="route-bar" role="status" aria-label="Refreshing" />}
      <aside className="sidebar" id="admin-sidebar">
        <div className="side-brand">
          <BrandMark />
          <span className="brand-word">{BRAND_NAME.toUpperCase()}</span>
          <button
            type="button"
            className="side-close"
            aria-label="Close menu"
            onClick={() => setNavOpen(false)}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {tabs?.some((t) => SEARCH_TABS.includes(t)) && <GlobalSearch />}
        <nav className="side-nav" aria-label="Main">
          {/* Open to every member (the page has no tab), so it sits above the tab-gated groups.
              The count stays until each item is opened or "Mark all read" is used. */}
          {tabs && (
            <div className="side-group">
              <NavLink
                to="/notifications"
                className={() =>
                  `side-link${path === '/notifications' ? ' active' : ''}${unread ? ' has-unread' : ''}`
                }
                aria-current={path === '/notifications' ? 'page' : undefined}
              >
                <Bell size={17} aria-hidden="true" />
                <span className="side-label">Notifications</span>
                {unread > 0 && (
                  <>
                    <span className="sr-only">, {unread} unread</span>
                    {/* Keyed on the count so the pop replays when new activity lands. */}
                    <span key={unread} className="side-count" aria-hidden="true">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  </>
                )}
              </NavLink>
            </div>
          )}
          {NAV.map((group, gi) => {
            const entries = group.filter(visible);
            if (!entries.length) return null;
            return (
              <div className="side-group" key={gi}>
                {entries.map(renderEntry)}
              </div>
            );
          })}
        </nav>
        <div className="side-foot">
          <div className="side-user" title={email}>
            <span className="side-avatar" aria-hidden="true">
              {(email[0] ?? '?').toUpperCase()}
            </span>
            <span className="side-email">{email}</span>
          </div>
          <div className="side-actions">
            <button type="button" className="side-action" onClick={() => setShowPasswordModal(true)}>
              <KeyRound size={15} aria-hidden="true" />
              Change password
            </button>
            <button type="button" className="side-action side-action-out" onClick={() => signOut()}>
              <LogOut size={15} aria-hidden="true" />
              Sign out
            </button>
          </div>
        </div>
      </aside>
      <div className="nav-scrim" aria-hidden="true" onClick={() => setNavOpen(false)} />
      <main className="content" ref={paneRef}>
        {/* Sticky so the bell is reachable from anywhere in a long table, and outside the
            route-keyed wrapper below so opening the panel doesn't replay the page transition. */}
        <div className="appbar">
          <button
            type="button"
            className="icon-btn nav-toggle"
            aria-label="Open menu"
            aria-controls="admin-sidebar"
            aria-expanded={navOpen}
            onClick={() => setNavOpen(true)}
          >
            <Menu size={20} aria-hidden="true" />
          </button>
          <span className="appbar-brand">
            <BrandMark />
            <span className="brand-word">{BRAND_NAME.toUpperCase()}</span>
          </span>
          <span className="appbar-spacer" />
          <NotificationBell />
        </div>
        <div className="page" key={location.pathname}>
          {children}
        </div>
      </main>
      {showPasswordModal && <ChangePasswordModal onClose={() => setShowPasswordModal(false)} />}
    </div>
  );
}
