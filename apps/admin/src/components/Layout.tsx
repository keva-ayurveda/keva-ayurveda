import { NavLink, useLocation } from 'react-router-dom';
import { useEffect, useState, type ReactNode } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import {
  BadgePercent,
  CalendarCheck,
  FileHeart,
  FileText,
  KeyRound,
  Layers,
  LayoutDashboard,
  ListChecks, // yoga (client module, see YOGA.md)
  LibraryBig,
  LogOut,
  MapPin,
  Menu,
  Newspaper,
  Flower2, // yoga (client module, see YOGA.md)
  Package,
  PackagePlus,
  Receipt,
  Scale,
  Settings,
  Star,
  Undo2,
  UserCog,
  Users,
  Warehouse,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { APPOINTMENT_FLAGS, useFeatureFlags } from '../lib/queries';
import GlobalSearch from './GlobalSearch';
import ChangePasswordModal from './ChangePasswordModal';
import NotificationBell from './NotificationBell';
import { BRAND_LOGO, BRAND_NAME } from '../lib/brand';

/** The store emblem: `public/brand-logo.svg`, replaced per client. */
function BrandMark() {
  return <img className="brand-mark" src={BRAND_LOGO} alt="" aria-hidden="true" />;
}

interface NavEntry {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Owner and manager only. */
  managers?: boolean;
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
      managers: true,
      children: [{ to: '/reconciliation', label: 'Reconciliation', icon: Scale, managers: true }],
    },
  ],
  [
    { to: '/', label: 'Products', icon: Package },
    { to: '/collections', label: 'Collections', icon: LibraryBig },
    {
      to: '/inventory',
      label: 'Inventory',
      icon: Warehouse,
      children: [
        { to: '/inventory/receive', label: 'Receive stock', icon: PackagePlus },
        { to: '/inventory/batches', label: 'Batches', icon: Layers },
        { to: '/inventory/locations', label: 'Locations', icon: MapPin },
      ],
    },
  ],
  [
    { to: '/orders', label: 'Orders', icon: Receipt },
    { to: '/returns', label: 'Returns', icon: Undo2 },
    { to: '/appointments', label: 'Appointments', icon: CalendarCheck, flags: APPOINTMENT_FLAGS },
    { to: '/prescriptions', label: 'Prescriptions', icon: FileHeart, managers: true },
  ],
  [
    { to: '/customers', label: 'Customers', icon: Users },
    { to: '/reviews', label: 'Reviews', icon: Star },
    { to: '/discounts', label: 'Discounts', icon: BadgePercent },
  ],
  [
    { to: '/content', label: 'Content', icon: FileText },
    { to: '/blog', label: 'Blog', icon: Newspaper },
    // yoga (client module, see YOGA.md)
    {
      to: '/yoga',
      label: 'Yoga',
      icon: Flower2,
      flags: ['yoga_courses'],
      children: [
        { to: '/yoga/enrolments', label: 'Enrolments', icon: Users },
        { to: '/yoga/challenge', label: 'Challenge', icon: ListChecks },
      ],
    },
    { to: '/staff', label: 'Staff', icon: UserCog, managers: true },
    { to: '/settings', label: 'Settings', icon: Settings, managers: true },
  ],
];

/** Is `path` this entry's own page, or a page beneath it? Products lives at `/` and `/products/*`. */
function inSection(entry: NavEntry, path: string): boolean {
  if (entry.to === '/') return path === '/' || path.startsWith('/products');
  return path === entry.to || path.startsWith(`${entry.to}/`);
}

export default function Layout({ children }: { children: ReactNode }) {
  const { session, role, signOut } = useAuth();
  const location = useLocation();
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  // Below the tablet breakpoint the sidebar becomes a drawer behind a menu button.
  const [navOpen, setNavOpen] = useState(false);
  // staleTime is 0 and refetchOnWindowFocus is on, so background revalidation is
  // constant. Surface it as a hairline rather than tearing the table down to
  // skeletons every time the window regains focus.
  const fetching = useIsFetching();
  const isManager = role === 'owner' || role === 'manager';
  const path = location.pathname;
  const email = session?.user.email ?? '';

  // Navigating from the drawer closes it.
  useEffect(() => setNavOpen(false), [path]);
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
  const visible = (e: NavEntry) => (!e.managers || isManager) && (!e.flags || flagOn(e.flags));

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
        <GlobalSearch />
        <nav className="side-nav" aria-label="Main">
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
      <main className="content">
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
