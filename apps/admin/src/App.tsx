import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { AuthProvider, useAuth } from './lib/auth';
import Layout from './components/Layout';
import Login from './pages/Login';
import Mfa from './pages/Mfa';
import Products from './pages/Products';
import ProductForm from './pages/ProductForm';
import Orders from './pages/Orders';
import OrderDetail from './pages/OrderDetail';
import Returns from './pages/Returns';
import ReturnDetail from './pages/ReturnDetail';
import Appointments from './pages/Appointments';
import Reviews from './pages/Reviews';
import Customers from './pages/Customers';
import CustomerDetail from './pages/CustomerDetail';
import Discounts from './pages/Discounts';
import Collections from './pages/Collections';
import CollectionForm from './pages/CollectionForm';
import Staff from './pages/Staff';
import Settings from './pages/Settings';
import Content from './pages/Content';
import PageForm from './pages/PageForm';
import { blogRoutes } from './pages/blog/routes';
import { enquiryRoutes } from './pages/enquiries/routes'; // enquiries (client module, see FRANCHISE.md)
import { franchiseRoutes } from './pages/franchise/routes'; // franchise (client module, see FRANCHISE.md)
import { yogaRoutes } from './pages/yoga/routes'; // yoga (client module, see YOGA.md)
import Notifications from './pages/Notifications';
import Dashboard from './pages/Dashboard';
import Inventory from './pages/Inventory';
import InventoryItem from './pages/InventoryItem';
import ReceiveStock from './pages/ReceiveStock';
import Locations from './pages/Locations';
import Batches from './pages/Batches';
import Prescriptions from './pages/Prescriptions';
import Reconciliation from './pages/Reconciliation';
import { BRAND_NAME } from './lib/brand';
import NoAccess from './pages/NoAccess';
import { ADMIN_TABS, type AdminTabId } from '@store/core';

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
  return <Layout>{children}</Layout>;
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
          <Routes>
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
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
