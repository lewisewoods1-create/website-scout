import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { money } from '@/lib/format';
import { useStore } from '@/context/StoreContext';
import { Toggle, useToast } from '@/components/ui';
import { PageHeader } from './AdminLayout';

interface Summary {
  orders: number; revenue_pence: number; delivery_fees_pence: number; platform_fees_pence: number;
  discounts_pence: number; avg_order_pence: number; delivery_orders: number; collection_orders: number;
}

const ranges = [
  { key: 'today', label: 'Today', from: () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; } },
  { key: '7d', label: '7 days', from: () => new Date(Date.now() - 7 * 864e5) },
  { key: '30d', label: '30 days', from: () => new Date(Date.now() - 30 * 864e5) },
];

export function OverviewPage() {
  const { store, reload } = useStore();
  const toast = useToast();
  const [range, setRange] = useState(ranges[0]);
  const [s, setS] = useState<Summary | null>(null);
  const [live, setLive] = useState({ open: 0, newOrders: 0, customers: 0 });

  useEffect(() => {
    supabase.rpc('sales_summary', { p_from: range.from().toISOString(), p_to: new Date(Date.now() + 60e3).toISOString() })
      .then(({ data }) => setS(data as Summary));
  }, [range]);

  useEffect(() => {
    Promise.all([
      supabase.from('orders').select('id', { count: 'exact', head: true }).in('status', ['placed', 'accepted', 'preparing', 'out_for_delivery']),
      supabase.from('orders').select('id', { count: 'exact', head: true }).eq('status', 'placed'),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'customer'),
    ]).then(([a, b, c]) => setLive({ open: a.count ?? 0, newOrders: b.count ?? 0, customers: c.count ?? 0 }));
  }, []);

  const setAccepting = async (v: boolean) => {
    const { error } = await supabase.rpc('set_accepting_orders', { p_value: v });
    if (error) return toast(error.message, 'error');
    await reload();
    toast(v ? 'Now taking orders' : 'Orders paused');
  };

  const tiles = s ? [
    { label: 'Completed orders', value: String(s.orders) },
    { label: 'Revenue', value: money(s.revenue_pence) },
    { label: 'Average order', value: money(s.avg_order_pence) },
    { label: 'Delivery fees', value: money(s.delivery_fees_pence) },
    { label: 'Rewards given', value: money(s.discounts_pence) },
    { label: 'Delivery / collection', value: `${s.delivery_orders} / ${s.collection_orders}` },
  ] : [];

  return (
    <>
      <PageHeader title="Overview" sub={new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}>
        <div className="flex rounded-xl bg-white p-1 ring-1 ring-stone-200">
          {ranges.map((r) => (
            <button key={r.key} onClick={() => setRange(r)} className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${range.key === r.key ? 'bg-stone-900 text-white' : 'text-stone-600'}`}>{r.label}</button>
          ))}
        </div>
      </PageHeader>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Link to="/admin/orders" className={`card p-4 ${live.newOrders ? 'ring-2 ring-amber-400' : ''}`}>
          <p className="text-xs font-semibold uppercase text-stone-500">New orders waiting</p>
          <p className="mt-1 text-3xl font-extrabold">{live.newOrders}</p>
        </Link>
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase text-stone-500">In progress</p>
          <p className="mt-1 text-3xl font-extrabold">{live.open}</p>
        </div>
        <div className="card p-4">
          <Toggle label="Taking orders" hint="Pause instantly if the kitchen is slammed" checked={Boolean(store?.accepting_orders)} onChange={setAccepting} />
          <p className="text-xs text-stone-500">{live.customers} customer accounts</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t) => (
          <div key={t.label} className="card p-4">
            <p className="text-xs font-semibold uppercase text-stone-500">{t.label}</p>
            <p className="mt-1 text-2xl font-extrabold tabular-nums">{t.value}</p>
          </div>
        ))}
      </div>
    </>
  );
}
