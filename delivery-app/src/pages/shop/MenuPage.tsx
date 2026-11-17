import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bike, Clock, Gift, Plus, ShoppingBag } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { money } from '@/lib/format';
import type { Category, Product } from '@/lib/types';
import { useStore } from '@/context/StoreContext';
import { useCart } from '@/context/CartContext';
import { useAuth } from '@/context/AuthContext';
import { PageSpinner, useToast } from '@/components/ui';

export function MenuPage() {
  const { store, isOpen } = useStore();
  const { profile } = useAuth();
  const cart = useCart();
  const toast = useToast();
  const [cats, setCats] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      supabase.from('categories').select('*').eq('is_active', true).order('sort_order'),
      supabase.from('products').select('*').eq('is_active', true).order('sort_order'),
    ]).then(([c, p]) => {
      setCats((c.data ?? []) as Category[]);
      setProducts((p.data ?? []) as Product[]);
    });
  }, []);

  const grouped = useMemo(() => {
    const byCat = new Map<string, Product[]>();
    for (const p of products ?? []) {
      const k = p.category_id ?? 'other';
      byCat.set(k, [...(byCat.get(k) ?? []), p]);
    }
    const out = cats.filter((c) => byCat.has(c.id)).map((c) => ({ id: c.id, name: c.name, items: byCat.get(c.id)! }));
    if (byCat.has('other')) out.push({ id: 'other', name: 'More', items: byCat.get('other')! });
    return out;
  }, [cats, products]);

  if (!store || !products) return <PageSpinner />;

  const add = (p: Product) => {
    cart.add(p);
    toast(`Added ${p.name}`);
  };

  return (
    <>
      <section
        className="relative -mx-4 mb-6 overflow-hidden px-6 py-12 sm:mx-0 sm:mt-6 sm:rounded-3xl sm:px-10 sm:py-16"
        style={store.hero_image_url
          ? { backgroundImage: `linear-gradient(90deg,rgba(0,0,0,.65),rgba(0,0,0,.15)),url(${store.hero_image_url})`, backgroundSize: 'cover', backgroundPosition: 'center' }
          : undefined}
      >
        {!store.hero_image_url && <div className="absolute inset-0 bg-brand" />}
        <div className="relative max-w-lg text-white">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">{store.name}</h1>
          {store.tagline && <p className="mt-3 text-base text-white/85 sm:text-lg">{store.tagline}</p>}
          <div className="mt-6 flex flex-wrap gap-2 text-xs font-semibold">
            {store.delivery_enabled && (
              <span className="chip bg-white/15 text-white ring-1 ring-white/25 backdrop-blur">
                <Bike className="h-3.5 w-3.5" /> Delivery from {money(store.delivery_base_fee_pence)} · within {store.max_delivery_miles} mi
              </span>
            )}
            <span className="chip bg-white/15 text-white ring-1 ring-white/25 backdrop-blur">
              <Clock className="h-3.5 w-3.5" /> ~{store.prep_time_minutes} min
            </span>
            {store.min_order_pence > 0 && (
              <span className="chip bg-white/15 text-white ring-1 ring-white/25 backdrop-blur">Min {money(store.min_order_pence)}</span>
            )}
          </div>
        </div>
      </section>

      {!isOpen && (
        <div className="mb-6 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200">
          We're not taking orders right now. Have a browse and come back soon.
        </div>
      )}

      {store.points_enabled && (
        <Link to={profile ? '/account' : '/login'} className="card mb-6 flex items-center gap-3 p-4 hover:ring-brand">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand"><Gift className="h-5 w-5" /></span>
          <span className="flex-1 text-sm">
            {profile
              ? <><b>{profile.points_balance} points</b> available. You earn {store.points_per_pound} per £1 spent.</>
              : <><b>Earn {store.points_per_pound} point per £1</b> and swap them for money off. Create a free account.</>}
          </span>
        </Link>
      )}

      <nav className="sticky top-16 z-20 -mx-4 mb-4 flex gap-2 overflow-x-auto bg-stone-50/95 px-4 py-3 backdrop-blur">
        {grouped.map((g) => (
          <a key={g.id} href={`#cat-${g.id}`} onClick={() => setActive(g.id)}
            className={`chip shrink-0 px-3.5 py-1.5 text-sm ring-1 ${active === g.id ? 'bg-stone-900 text-white ring-stone-900' : 'bg-white ring-stone-200'}`}>
            {g.name}
          </a>
        ))}
      </nav>

      {grouped.length === 0 && <p className="py-16 text-center text-stone-500">The menu is being updated. Check back shortly.</p>}

      {grouped.map((g) => (
        <section key={g.id} id={`cat-${g.id}`} className="mb-10 scroll-mt-32">
          <h2 className="mb-3 text-xl font-extrabold tracking-tight">{g.name}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {g.items.map((p) => (
              <article key={p.id} className={`card flex gap-4 p-3 ${!p.is_available ? 'opacity-60' : ''}`}>
                <div className="min-w-0 flex-1 py-1 pl-1">
                  <h3 className="font-bold">{p.name}</h3>
                  {p.description && <p className="mt-1 line-clamp-2 text-sm text-stone-500">{p.description}</p>}
                  <div className="mt-3 flex items-center gap-3">
                    <span className="font-semibold">{money(p.price_pence)}</span>
                    {p.is_featured && <span className="chip bg-brand/10 text-brand">Popular</span>}
                    {!p.is_available && <span className="chip bg-stone-100 text-stone-500">Sold out</span>}
                  </div>
                </div>
                <div className="relative h-28 w-28 shrink-0">
                  {p.image_url
                    ? <img src={p.image_url} alt="" loading="lazy" className="h-full w-full rounded-xl object-cover" />
                    : <div className="flex h-full w-full items-center justify-center rounded-xl bg-stone-100 text-stone-300"><ShoppingBag className="h-8 w-8" /></div>}
                  <button disabled={!p.is_available} onClick={() => add(p)} aria-label={`Add ${p.name}`}
                    className="btn-primary absolute -bottom-2 -right-2 h-10 w-10 rounded-full p-0 shadow-lg">
                    <Plus className="h-5 w-5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}

      {cart.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-4 sm:hidden">
          <button className="btn-primary w-full justify-between py-3.5 text-base shadow-xl" onClick={() => cart.setOpen(true)}>
            <span>View basket · {cart.count}</span><span>{money(cart.subtotal)}</span>
          </button>
        </div>
      )}
    </>
  );
}
