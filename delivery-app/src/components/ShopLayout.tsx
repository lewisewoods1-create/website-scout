import { Link, NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, ShoppingBag, Truck, User } from 'lucide-react';
import { useAuth, isStaffRole } from '@/context/AuthContext';
import { useCart } from '@/context/CartContext';
import { useStore } from '@/context/StoreContext';
import { CartDrawer } from './CartDrawer';

export function ShopLayout() {
  const { store, isOpen } = useStore();
  const { profile } = useAuth();
  const cart = useCart();

  return (
    <div className="min-h-screen pb-24">
      <header className="sticky top-0 z-30 border-b border-stone-200/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4">
          <Link to="/" className="flex min-w-0 items-center gap-2.5">
            {store?.logo_url
              ? <img src={store.logo_url} alt="" className="h-9 w-9 rounded-xl object-cover" />
              : <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand font-extrabold text-brand-fg">{store?.name?.[0] ?? '•'}</span>}
            <span className="truncate font-extrabold tracking-tight">{store?.name ?? ''}</span>
          </Link>
          <span className={`chip hidden sm:inline-flex ${isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-stone-100 text-stone-500'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${isOpen ? 'bg-emerald-500' : 'bg-stone-400'}`} />
            {isOpen ? 'Open now' : 'Closed'}
          </span>
          <nav className="ml-auto flex items-center gap-1">
            {isStaffRole(profile?.role) && (
              <NavLink to="/admin" className="btn-ghost btn-sm"><LayoutDashboard className="h-4 w-4" /><span className="hidden sm:inline">Admin</span></NavLink>
            )}
            {profile?.role === 'driver' && (
              <NavLink to="/driver" className="btn-ghost btn-sm"><Truck className="h-4 w-4" /><span className="hidden sm:inline">Deliveries</span></NavLink>
            )}
            <NavLink to={profile ? '/account' : '/login'} className="btn-ghost btn-sm">
              <User className="h-4 w-4" />
              <span className="hidden sm:inline">{profile ? `${profile.points_balance} pts` : 'Sign in'}</span>
            </NavLink>
            <button className="btn-primary btn-sm relative" onClick={() => cart.setOpen(true)}>
              <ShoppingBag className="h-4 w-4" />
              <span>{cart.count}</span>
            </button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4">
        <Outlet />
      </main>
      <CartDrawer />
    </div>
  );
}
