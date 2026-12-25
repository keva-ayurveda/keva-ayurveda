import { lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Sentry from '@sentry/react';
import { AuthProvider, useAuth } from './lib/auth';
import Layout from './components/Layout';
import PageFallback from './components/PageFallback';
import Login from './pages/Login';
import Mfa from './pages/Mfa';
import Products from './pages/Products';
import NoAccess from './pages/NoAccess';
import { blogRoutes } from './pages/blog/routes';
import { enquiryRoutes } from './pages/enquiries/routes'; // enquiries (client module, see FRANCHISE.md)
import { franchiseRoutes } from './pages/franchise/routes'; // franchise (client module, see FRANCHISE.md)
import { yogaRoutes } from './pages/yoga/routes'; // yoga (client module, see YOGA.md)
import { BRAND_NAME } from './lib/brand';
import { ADMIN_TABS, type AdminTabId } from '@store/core';

// Sentry names a page load or navigation by its route pattern (/orders/:id), not by the URL.
const SentryRoutes = Sentry.withSentryReactRouterV6Routing(Routes);

// Every other page is its own chunk, fetched the first time it is opened. Login, Mfa, the Layout
// shell and Products (the `/` home page) stay eager so the first screen never waits on a second
// request; the Suspense boundary in `Protected` shows a skeleton inside the shell while a chunk loads.
const ProductForm = lazy(() => import('./pages/ProductForm'));
const Orders = lazy(() => import('./pages/Orders'));
const OrderDetail = lazy(() => import('./pages/OrderDetail'));
const Returns = lazy(() => import('./pages/Returns'));
const ReturnDetail = lazy(() => import('./pages/ReturnDetail'));
const Appointments = lazy(() => import('./pages/Appointments'));
const Reviews = lazy(() => import('./pages/Reviews'));
const Customers = lazy(() => import('./pages/Customers'));
const CustomerDetail = lazy(() => import('./pages/CustomerDetail'));
const Discounts = lazy(() => import('./pages/Discounts'));
const Collections = lazy(() => import('./pages/Collections'));
const CollectionForm = lazy(() => import('./pages/CollectionForm'));
const Staff = lazy(() => import('./pages/Staff'));
const Settings = lazy(() => import('./pages/Settings'));
const Content = lazy(() => import('./pages/Content'));
const PageForm = lazy(() => import('./pages/PageForm'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Inventory = lazy(() => import('./pages/Inventory'));
const InventoryItem = lazy(() => import('./pages/InventoryItem'));
const ReceiveStock = lazy(() => import('./pages/ReceiveStock'));
const Locations = lazy(() => import('./pages/Locations'));
const Batches = lazy(() => import('./pages/Batches'));
const Prescriptions = lazy(() => import('./pages/Prescriptions'));
const Reconciliation = lazy(() => import('./pages/Reconciliation'));

/** Branded boot state — the auth check runs before any shell exists to skeleton. */
function BootSplash() {
  return (
    <div className="boot">
      <div className="boot-mark" aria-hidden="true" />
      <span className="boot-word">{BRAND_NAME.toUpperCase()}</span>
    </div>
  );
}

/**
 * A page that belongs to an admin tab renders only for members who have it (`tabs` from
 * /v1/admin/me); anyone else gets the no-access page. Pages without a tab (notifications) are open
 * to every member.
 */
function Protected({ children, tab }: { children: ReactNode; tab?: AdminTabId }) {
  const { session, loading, configured, mfaPending, tabs } = useAuth();
  if (!configured)
    return <div className="center">Set VITE_SUPABASE_* in apps/admin/.env.local, then reload.</div>;
  if (loading) return <BootSplash />;
  if (!session) return <Navigate to="/login" replace />;
  // A password alone does not open the shell: the TOTP step must be done for this session.
  if (mfaPending) return <Navigate to="/mfa" replace />;
  // Wait for /v1/admin/me before deciding, so a page never flashes "no access" (or fires calls the
  // API would refuse) while the member's tabs are loading.
  if (tab && tabs === null) return <Layout>{null}</Layout>;
  if (tab && !tabs?.includes(tab))
    return (
      <Layout>
        <NoAccess />
      </Layout>
    );
  return (
    <Layout>
      <Suspense fallback={<PageFallback />}>{children}</Suspense>
    </Layout>
  );
}

/** `/` is Products; a member without Products lands on their first tab instead. */
function Home() {
  const { tabs } = useAuth();
  if (tabs === null) return null;
  if (tabs.includes('products')) return <Products />;
  const first = ADMIN_TABS.find((t) => tabs.includes(t.id));
  return first ? <Navigate to={first.path} replace /> : <NoAccess />;
}

// staleTime: 0 (the default) so every remount and every window refocus always revalidates —
// this is an internal admin tool with low traffic, so correctness beats cutting network chatter.
const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: true } },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <SentryRoutes>
            <Route path="/login" element={<Login />} />
            <Route path="/mfa" element={<Mfa />} />
            <Route
              path="/"
              element={
                <Protected>
                  <Home />
                </Protected>
              }
            />
            <Route
              path="/products/new"
              element={
                <Protected tab="products">
                  <ProductForm />
                </Protected>
              }
            />
            <Route
              path="/products/:id"
              element={
                <Protected tab="products">
                  <ProductForm />
                </Protected>
              }
            />
            <Route
              path="/dashboard"
              element={
                <Protected tab="dashboard">
                  <Dashboard />
                </Protected>
              }
            />
            <Route
              path="/reconciliation"
              element={
                <Protected tab="dashboard">
                  <Reconciliation />
                </Protected>
              }
            />
            <Route
              path="/inventory"
              element={
                <Protected tab="inventory">
                  <Inventory />
                </Protected>
              }
            />
            <Route
              path="/inventory/receive"
              element={
                <Protected tab="inventory">
                  <ReceiveStock />
                </Protected>
              }
            />
            <Route
              path="/inventory/batches"
              element={
                <Protected tab="inventory">
                  <Batches />
                </Protected>
              }
            />
            <Route
              path="/inventory/locations"
              element={
                <Protected tab="inventory">
                  <Locations />
                </Protected>
              }
            />
            <Route
              path="/inventory/:variantId"
              element={
                <Protected tab="inventory">
                  <InventoryItem />
                </Protected>
              }
            />
            <Route
              path="/prescriptions"
              element={
                <Protected tab="prescriptions">
                  <Prescriptions />
                </Protected>
              }
            />
            <Route
              path="/collections"
              element={
                <Protected tab="collections">
                  <Collections />
                </Protected>
              }
            />
            <Route
              path="/collections/new"
              element={
                <Protected tab="collections">
                  <CollectionForm />
                </Protected>
              }
            />
            <Route
              path="/collections/:id"
              element={
                <Protected tab="collections">
                  <CollectionForm />
                </Protected>
              }
            />
            <Route
              path="/orders"
              element={
                <Protected tab="orders">
                  <Orders />
                </Protected>
              }
            />
            <Route
              path="/orders/:id"
              element={
                <Protected tab="orders">
                  <OrderDetail />
                </Protected>
              }
            />
            <Route
              path="/appointments"
              element={
                <Protected tab="appointments">
                  <Appointments />
                </Protected>
              }
            />
            <Route
              path="/returns"
              element={
                <Protected tab="returns">
                  <Returns />
                </Protected>
              }
            />
            <Route
              path="/returns/:id"
              element={
                <Protected tab="returns">
                  <ReturnDetail />
                </Protected>
              }
            />
            <Route
              path="/reviews"
              element={
                <Protected tab="reviews">
                  <Reviews />
                </Protected>
              }
            />
            <Route
              path="/customers"
              element={
                <Protected tab="customers">
                  <Customers />
                </Protected>
              }
            />
            <Route
              path="/customers/:id"
              element={
                <Protected tab="customers">
                  <CustomerDetail />
                </Protected>
              }
            />
            <Route
              path="/discounts"
              element={
                <Protected tab="discounts">
                  <Discounts />
                </Protected>
              }
            />
            <Route
              path="/content"
              element={
                <Protected tab="content">
                  <Content />
                </Protected>
              }
            />
            <Route
              path="/content/pages/new"
              element={
                <Protected tab="content">
                  <PageForm />
                </Protected>
              }
            />
            <Route
              path="/content/pages/:id"
              element={
                <Protected tab="content">
                  <PageForm />
                </Protected>
              }
            />
            {blogRoutes((page) => <Protected tab="blog">{page}</Protected>)}
            {/* enquiries (client module, see FRANCHISE.md) */}
            {enquiryRoutes((page) => <Protected tab="appointments">{page}</Protected>)}
            {/* franchise (client module, see FRANCHISE.md) */}
            {franchiseRoutes((page) => <Protected tab="appointments">{page}</Protected>)}
            {/* yoga (client module, see YOGA.md) */}
            {yogaRoutes((page) => <Protected tab="yoga">{page}</Protected>)}
            <Route
              path="/notifications"
              element={
                <Protected>
                  <Notifications />
                </Protected>
              }
            />
            <Route
              path="/staff"
              element={
                <Protected tab="staff">
                  <Staff />
                </Protected>
              }
            />
            <Route
              path="/settings"
              element={
                <Protected tab="settings">
                  <Settings />
                </Protected>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </SentryRoutes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
