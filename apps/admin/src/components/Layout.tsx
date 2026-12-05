import { NavLink, useLocation } from 'react-router-dom';
import { useState, type ReactNode } from 'react';
import { useIsFetching } from '@tanstack/react-query';
import { useAuth } from '../lib/auth';
import GlobalSearch from './GlobalSearch';
import ChangePasswordModal from './ChangePasswordModal';
import NotificationBell from './NotificationBell';
import { BRAND_LOGO, BRAND_NAME } from '../lib/brand';

/** The store emblem: `public/brand-logo.svg`, replaced per client. */
function BrandMark() {
  return <img className="brand-mark" src={BRAND_LOGO} alt="" aria-hidden="true" />;
}

export default function Layout({ children }: { children: ReactNode }) {
  const { session, role, signOut } = useAuth();
  const location = useLocation();
  const active = ({ isActive }: { isActive: boolean }) => (isActive ? 'active' : '');
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  // staleTime is 0 and refetchOnWindowFocus is on, so background revalidation is
  // constant. Surface it as a hairline rather than tearing the table down to
  // skeletons every time the window regains focus.
  const fetching = useIsFetching();
  return (
    <div className="app">
      {fetching > 0 && <div className="route-bar" role="status" aria-label="Refreshing" />}
      <aside className="sidebar">
        <div className="side-brand">
          <BrandMark />
          <span className="brand-word">{BRAND_NAME.toUpperCase()}</span>
        </div>
        <GlobalSearch />
        <nav className="side-nav">
          {(role === 'owner' || role === 'manager') && (
            <NavLink to="/dashboard" className={active}>
              Dashboard
            </NavLink>
          )}
          <NavLink to="/" end className={active}>
            Products
          </NavLink>
          <NavLink to="/inventory" className={active}>
            Inventory
          </NavLink>
          <NavLink to="/collections" className={active}>
            Collections
          </NavLink>
          <NavLink to="/orders" className={active}>
            Orders
          </NavLink>
          <NavLink to="/returns" className={active}>
            Returns
          </NavLink>
          {(role === 'owner' || role === 'manager') && (
            <NavLink to="/prescriptions" className={active}>
              Prescriptions
            </NavLink>
          )}
          <NavLink to="/reviews" className={active}>
            Reviews
          </NavLink>
          <NavLink to="/customers" className={active}>
            Customers
          </NavLink>
          <NavLink to="/discounts" className={active}>
            Discounts
          </NavLink>
          <NavLink to="/content" className={active}>
            Content
          </NavLink>
          {(role === 'owner' || role === 'manager') && (
            <NavLink to="/staff" className={active}>
              Staff
            </NavLink>
          )}
          {(role === 'owner' || role === 'manager') && (
            <NavLink to="/settings" className={active}>
              Settings
            </NavLink>
          )}
        </nav>
        <div className="side-foot">
          {session?.user.email}
          <br />
          <a style={{ cursor: 'pointer' }} onClick={() => setShowPasswordModal(true)}>
            Change password
          </a>
          {' · '}
          <a style={{ cursor: 'pointer', color: 'var(--sidebar-accent)' }} onClick={() => signOut()}>
            Sign out
          </a>
        </div>
      </aside>
      <main className="content">
        {/* Sticky so the bell is reachable from anywhere in a long table, and outside the
            route-keyed wrapper below so opening the panel doesn't replay the page transition. */}
        <div className="appbar">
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
