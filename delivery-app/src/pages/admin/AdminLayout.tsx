import { NavLink, Outlet } from 'react-router-dom';
import { BarChart3, ClipboardList, Gift, Percent, Settings, ShoppingBasket, Store, Users, UserCog } from 'lucide-react';
import { useAuth, isOwnerRole } from '@/context/AuthContext';
import { useStore } from '@/context/StoreContext';

export function AdminLayout() {
  const { profile } = useAuth();
  const { store, isOpen } = useStore();
  const owner = isOwnerRole(profile?.role);

  const links = [
    { to: '/admin', end: true, icon: BarChart3, label: 'Overview' },
    { to: '/admin/orders', icon: ClipboardList, label: 'Orders' },
    { to: '/admin/menu', icon: ShoppingBasket, label: 'Menu' },
    { to: '/admin/rewards', icon: Gift, label: 'Points & rewards' },
    { to: '/admin/customers', icon: Users, label: 'Customers' },
    ...(owner ? [{ to: '/admin/team', icon: UserCog, label: 'Team & drivers' }] : []),
    ...(owner ? [{ to: '/admin/settings', icon: Settings, label: 'Settings' }] : []),
    ...(profile?.role === 'platform' ? [{ to: '/admin/platform', icon: Percent, label: 'Platform fees' }] : []),
  ];

  return (
    <div className="min-h-screen lg:flex">
      <aside className="border-b border-stone-200 bg-white lg:sticky lg:top-0 lg:h-screen lg:w-60 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="flex items-center gap-2 px-4 py-4">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-sm font-extrabold text-brand-fg">{store?.name?.[0]}</span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{store?.name}</p>
            <p className={`text-xs ${isOpen ? 'text-emerald-600' : 'text-stone-400'}`}>{isOpen ? '● Taking orders' : '○ Closed'}</p>
          </div>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 lg:flex-col lg:overflow-visible">
          {links.map(({ to, end, icon: Icon, label }) => (
            <NavLink key={to} to={to} end={end}
              className={({ isActive }) => `flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand/10 text-brand' : 'text-stone-600 hover:bg-stone-100'}`}>
              <Icon className="h-4 w-4" /> {label}
            </NavLink>
          ))}
          <NavLink to="/" className="flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100 lg:mt-4">
            <Store className="h-4 w-4" /> View shop
          </NavLink>
        </nav>
      </aside>
      <main className="min-w-0 flex-1 p-4 lg:p-8">
        <Outlet />
      </main>
    </div>
  );
}

export const PageHeader = ({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
      {sub && <p className="mt-0.5 text-sm text-stone-500">{sub}</p>}
    </div>
    {children && <div className="flex flex-wrap gap-2">{children}</div>}
  </div>
);
