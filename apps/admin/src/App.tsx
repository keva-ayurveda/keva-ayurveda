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

/** Branded boot state — the auth check runs before any shell exists to skeleton. */
function BootSplash() {
  return (
    <div className="boot">
      <div className="boot-mark" aria-hidden="true" />
      <span className="boot-word">{BRAND_NAME.toUpperCase()}</span>
    </div>
  );
}

function Protected({ children }: { children: ReactNode }) {
  const { session, loading, configured, mfaPending } = useAuth();
  if (!configured)
    return <div className="center">Set VITE_SUPABASE_* in apps/admin/.env.local, then reload.</div>;
  if (loading) return <BootSplash />;
  if (!session) return <Navigate to="/login" replace />;
  // A password alone does not open the shell: the TOTP step must be done for this session.
  if (mfaPending) return <Navigate to="/mfa" replace />;
  return <Layout>{children}</Layout>;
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
                  <Products />
                </Protected>
              }
            />
            <Route
              path="/products/new"
              element={
                <Protected>
                  <ProductForm />
                </Protected>
              }
            />
            <Route
              path="/products/:id"
              element={
                <Protected>
                  <ProductForm />
                </Protected>
              }
            />
            <Route
              path="/dashboard"
              element={
                <Protected>
                  <Dashboard />
                </Protected>
              }
            />
            <Route
              path="/reconciliation"
              element={
                <Protected>
                  <Reconciliation />
                </Protected>
              }
            />
            <Route
              path="/inventory"
              element={
                <Protected>
                  <Inventory />
                </Protected>
              }
            />
            <Route
              path="/inventory/receive"
              element={
                <Protected>
                  <ReceiveStock />
                </Protected>
              }
            />
            <Route
              path="/inventory/batches"
              element={
                <Protected>
                  <Batches />
                </Protected>
              }
            />
            <Route
              path="/inventory/locations"
              element={
                <Protected>
                  <Locations />
                </Protected>
              }
            />
            <Route
              path="/inventory/:variantId"
              element={
                <Protected>
                  <InventoryItem />
                </Protected>
              }
            />
            <Route
              path="/prescriptions"
              element={
                <Protected>
                  <Prescriptions />
                </Protected>
              }
            />
            <Route
              path="/collections"
              element={
                <Protected>
                  <Collections />
                </Protected>
              }
            />
            <Route
              path="/collections/new"
              element={
                <Protected>
                  <CollectionForm />
                </Protected>
              }
            />
            <Route
              path="/collections/:id"
              element={
                <Protected>
                  <CollectionForm />
                </Protected>
              }
            />
            <Route
              path="/orders"
              element={
                <Protected>
                  <Orders />
                </Protected>
              }
            />
            <Route
              path="/orders/:id"
              element={
                <Protected>
                  <OrderDetail />
                </Protected>
              }
            />
            <Route
              path="/appointments"
              element={
                <Protected>
                  <Appointments />
                </Protected>
              }
            />
            <Route
              path="/returns"
              element={
                <Protected>
                  <Returns />
                </Protected>
              }
            />
            <Route
              path="/returns/:id"
              element={
                <Protected>
                  <ReturnDetail />
                </Protected>
              }
            />
            <Route
              path="/reviews"
              element={
                <Protected>
                  <Reviews />
                </Protected>
              }
            />
            <Route
              path="/customers"
              element={
                <Protected>
                  <Customers />
                </Protected>
              }
            />
            <Route
              path="/customers/:id"
              element={
                <Protected>
                  <CustomerDetail />
                </Protected>
              }
            />
            <Route
              path="/discounts"
              element={
                <Protected>
                  <Discounts />
                </Protected>
              }
            />
            <Route
              path="/content"
              element={
                <Protected>
                  <Content />
                </Protected>
              }
            />
            <Route
              path="/content/pages/new"
              element={
                <Protected>
                  <PageForm />
                </Protected>
              }
            />
            <Route
              path="/content/pages/:id"
              element={
                <Protected>
                  <PageForm />
                </Protected>
              }
            />
            {blogRoutes((page) => <Protected>{page}</Protected>)}
            {/* yoga (client module, see YOGA.md) */}
            {yogaRoutes((page) => <Protected>{page}</Protected>)}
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
                <Protected>
                  <Staff />
                </Protected>
              }
            />
            <Route
              path="/settings"
              element={
                <Protected>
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
