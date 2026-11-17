import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Gift, LogOut } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { money, timeAgo } from '@/lib/format';
import type { LedgerEntry, Order, Reward } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { useStore } from '@/context/StoreContext';
import { StatusBadge } from '@/components/StatusBadge';
import { PageSpinner, useToast } from '@/components/ui';

const reasonLabel: Record<LedgerEntry['reason'], string> = {
  order: 'Earned on order', redeem: 'Spent on reward', refund: 'Returned', reset: 'Points reset', adjust: 'Adjustment',
};

export function AccountPage() {
  const { profile, refreshProfile, signOut } = useAuth();
  const { store } = useStore();
  const toast = useToast();
  const nav = useNavigate();
  const [orders, setOrders] = useState<Order[]>([]);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [form, setForm] = useState({ full_name: '', phone: '', marketing_opt_in: false });

  useEffect(() => {
    if (!profile) return;
    setForm({ full_name: profile.full_name ?? '', phone: profile.phone ?? '', marketing_opt_in: profile.marketing_opt_in });
    supabase.from('orders').select('*').eq('customer_id', profile.id).order('created_at', { ascending: false }).limit(20)
      .then(({ data }) => setOrders((data ?? []) as Order[]));
    supabase.from('points_ledger').select('*').eq('user_id', profile.id).order('created_at', { ascending: false }).limit(20)
      .then(({ data }) => setLedger((data ?? []) as LedgerEntry[]));
    supabase.from('rewards').select('*').eq('is_active', true).order('points_cost')
      .then(({ data }) => setRewards((data ?? []) as Reward[]));
  }, [profile]);

  if (!profile) return <PageSpinner />;

  const next = rewards.find((r) => r.points_cost > profile.points_balance);

  const save = async () => {
    const { error } = await supabase.from('profiles').update(form).eq('id', profile.id);
    if (error) return toast(error.message, 'error');
    await refreshProfile();
    toast('Saved');
  };

  return (
    <div className="grid gap-6 py-8 lg:grid-cols-[1fr_1fr]">
      <div className="space-y-6">
        <section className="overflow-hidden rounded-3xl bg-brand p-6 text-brand-fg">
          <p className="text-sm opacity-80">Your points</p>
          <p className="text-5xl font-extrabold tracking-tight">{profile.points_balance}</p>
          {store?.points_enabled && <p className="mt-2 text-sm opacity-80">Earn {store.points_per_pound} point{store.points_per_pound === 1 ? '' : 's'} per £1. Lifetime: {profile.lifetime_points}.</p>}
          {next && (
            <div className="mt-4">
              <div className="h-2 overflow-hidden rounded-full bg-black/15">
                <div className="h-full rounded-full bg-white/90" style={{ width: `${Math.min(100, (profile.points_balance / next.points_cost) * 100)}%` }} />
              </div>
              <p className="mt-1.5 text-xs opacity-80">{next.points_cost - profile.points_balance} more for {next.name}</p>
            </div>
          )}
        </section>

        {rewards.length > 0 && (
          <section className="card divide-y">
            <h2 className="flex items-center gap-2 p-4 font-bold"><Gift className="h-4 w-4" /> Rewards</h2>
            {rewards.map((r) => (
              <div key={r.id} className="flex items-center justify-between p-4 text-sm">
                <div><p className="font-semibold">{r.name}</p>{r.description && <p className="text-stone-500">{r.description}</p>}</div>
                <span className={`chip ${profile.points_balance >= r.points_cost ? 'bg-brand text-brand-fg' : 'bg-stone-100 text-stone-500'}`}>{r.points_cost} pts</span>
              </div>
            ))}
            <p className="p-4 text-xs text-stone-500">Choose a reward at checkout.</p>
          </section>
        )}

        <section className="card p-4">
          <h2 className="mb-2 font-bold">Points history</h2>
          {ledger.length === 0 ? <p className="text-sm text-stone-500">No points yet. Place an order to start earning.</p> : (
            <ul className="divide-y text-sm">
              {ledger.map((l) => (
                <li key={l.id} className="flex justify-between py-2">
                  <span>{reasonLabel[l.reason]}{l.note ? ` · ${l.note}` : ''}<span className="block text-xs text-stone-400">{timeAgo(l.created_at)}</span></span>
                  <span className={`font-semibold ${l.delta > 0 ? 'text-emerald-600' : 'text-stone-500'}`}>{l.delta > 0 ? '+' : ''}{l.delta}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className="space-y-6">
        <section className="card p-4">
          <h2 className="mb-2 font-bold">Your orders</h2>
          {orders.length === 0 ? <p className="text-sm text-stone-500">No orders yet. <Link to="/" className="font-semibold text-brand">Browse the menu</Link></p> : (
            <ul className="divide-y">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link to={`/orders/${o.id}`} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <span><b>#{o.order_number}</b> <span className="text-stone-500">· {timeAgo(o.created_at)}</span></span>
                    <span className="flex items-center gap-2"><StatusBadge status={o.status} fulfilment={o.fulfilment} /> {money(o.total_pence)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card space-y-3 p-4">
          <h2 className="font-bold">Details</h2>
          <p className="text-sm text-stone-500">{profile.email}</p>
          <input className="input" placeholder="Name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
          <input className="input" placeholder="Mobile" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.marketing_opt_in} onChange={(e) => setForm({ ...form, marketing_opt_in: e.target.checked })} />
            Send me offers and double-points days
          </label>
          <div className="flex gap-2">
            <button className="btn-primary" onClick={save}>Save</button>
            <button className="btn-ghost ml-auto" onClick={async () => { await signOut(); nav('/'); }}><LogOut className="h-4 w-4" /> Sign out</button>
          </div>
        </section>
      </div>
    </div>
  );
}
