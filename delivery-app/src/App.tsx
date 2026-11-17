import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { StoreProvider } from '@/context/StoreContext';
import { CartProvider } from '@/context/CartContext';
import { PageSpinner, ToastProvider } from '@/components/ui';
import { ShopLayout } from '@/components/ShopLayout';
import { RequireRole } from '@/components/RequireRole';
import { isConfigured } from '@/lib/supabase';
import { MenuPage } from '@/pages/shop/MenuPage';
const CheckoutPage = lazy(() => import('@/pages/shop/CheckoutPage').then((m) => ({ default: m.CheckoutPage })));
import { OrderPage } from '@/pages/shop/OrderPage';
import { AccountPage } from '@/pages/shop/AccountPage';
import { LoginPage } from '@/pages/shop/LoginPage';
const AdminLayout = lazy(() => import('@/pages/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })));
const OverviewPage = lazy(() => import('@/pages/admin/OverviewPage').then((m) => ({ default: m.OverviewPage })));
const OrdersPage = lazy(() => import('@/pages/admin/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const AdminMenuPage = lazy(() => import('@/pages/admin/MenuPage').then((m) => ({ default: m.AdminMenuPage })));
const RewardsPage = lazy(() => import('@/pages/admin/RewardsPage').then((m) => ({ default: m.RewardsPage })));
const CustomersPage = lazy(() => import('@/pages/admin/CustomersPage').then((m) => ({ default: m.CustomersPage })));
const TeamPage = lazy(() => import('@/pages/admin/TeamPage').then((m) => ({ default: m.TeamPage })));
const SettingsPage = lazy(() => import('@/pages/admin/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const PlatformPage = lazy(() => import('@/pages/admin/PlatformPage').then((m) => ({ default: m.PlatformPage })));
const DriverPage = lazy(() => import('@/pages/driver/DriverPage').then((m) => ({ default: m.DriverPage })));

const STAFF = ['staff', 'owner', 'platform'] as const;
const OWNER = ['owner', 'platform'] as const;

export default function App() {
  if (!isConfigured) {
    return (
      <div className="mx-auto max-w-md p-8 text-sm">
        <h1 className="mb-2 text-xl font-bold">Almost there</h1>
        <p>Copy <code>.env.example</code> to <code>.env</code> and add your Supabase URL and anon key, then restart <code>npm run dev</code>.</p>
      </div>
    );
  }
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <StoreProvider>
            <CartProvider>
              <Suspense fallback={<PageSpinner />}>
              <Routes>
                <Route element={<ShopLayout />}>
                  <Route index element={<MenuPage />} />
                  <Route path="login" element={<LoginPage />} />
                  <Route path="checkout" element={<RequireRole><CheckoutPage /></RequireRole>} />
                  <Route path="orders/:id" element={<RequireRole><OrderPage /></RequireRole>} />
                  <Route path="account" element={<RequireRole><AccountPage /></RequireRole>} />
                  <Route path="driver" element={<RequireRole roles={['driver']}><DriverPage /></RequireRole>} />
                </Route>
                <Route path="admin" element={<RequireRole roles={[...STAFF]}><AdminLayout /></RequireRole>}>
                  <Route index element={<OverviewPage />} />
                  <Route path="orders" element={<OrdersPage />} />
                  <Route path="menu" element={<AdminMenuPage />} />
                  <Route path="rewards" element={<RewardsPage />} />
                  <Route path="customers" element={<CustomersPage />} />
                  <Route path="team" element={<RequireRole roles={[...OWNER]}><TeamPage /></RequireRole>} />
                  <Route path="settings" element={<RequireRole roles={[...OWNER]}><SettingsPage /></RequireRole>} />
                  <Route path="platform" element={<RequireRole roles={['platform']}><PlatformPage /></RequireRole>} />
                </Route>
                <Route path="*" element={<div className="p-10 text-center">Page not found</div>} />
              </Routes>
              </Suspense>
            </CartProvider>
          </StoreProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}
