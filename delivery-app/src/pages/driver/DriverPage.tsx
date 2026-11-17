import { useCallback, useEffect, useState } from 'react';
import { Banknote, Navigation, Phone } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { clock, money } from '@/lib/format';
import { directionsUrl } from '@/lib/geo';
import type { Order } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { StatusBadge } from '@/components/StatusBadge';
import { Empty, PageSpinner, useToast } from '@/components/ui';

/** Phone-first view for drivers: their assigned drops, one big button each. */
export function DriverPage() {
  const { profile } = useAuth();
  const toast = useToast();
  const [orders, setOrders] = useState<Order[] | null>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    const { data } = await supabase.from('orders').select('*, order_items(*)').eq('driver_id', profile.id)
      .in('status', ['accepted', 'preparing', 'out_for_delivery']).order('created_at');
    setOrders((data ?? []) as Order[]);
  }, [profile]);

  useEffect(() => {
    load();
    const ch = supabase.channel('driver').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, load).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [load]);

  const move = async (o: Order, status: 'out_for_delivery' | 'completed') => {
    if (status === 'completed' && o.payment_method === 'cash' && !confirm(`Collected ${money(o.total_pence)} cash?`)) return;
    const { error } = await supabase.rpc('update_order_status', { p_order_id: o.id, p_status: status });
    if (error) return toast(error.message, 'error');
    toast(status === 'completed' ? 'Delivered ✓' : 'On the way');
    load();
  };

  if (!orders) return <PageSpinner />;

  return (
    <div className="mx-auto max-w-lg space-y-4 py-6">
      <h1 className="text-2xl font-extrabold tracking-tight">Your deliveries</h1>
      {orders.length === 0 && <Empty title="No deliveries assigned">New drops appear here as soon as the shop assigns them.</Empty>}
      {orders.map((o) => (
        <article key={o.id} className="card space-y-3 p-4">
          <header className="flex items-center justify-between">
            <p className="text-lg font-extrabold">#{o.order_number}</p>
            <StatusBadge status={o.status} fulfilment={o.fulfilment} />
          </header>
          <div>
            <p className="font-semibold">{o.address_line1}{o.address_line2 ? `, ${o.address_line2}` : ''}</p>
            <p className="text-sm text-stone-500">{o.city} {o.postcode} · {o.distance_miles} mi · placed {clock(o.placed_at ?? o.created_at)}</p>
          </div>
          {o.notes && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">“{o.notes}”</p>}
          <p className="text-sm text-stone-600">{o.order_items?.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</p>
          {o.payment_method === 'cash' && o.payment_status !== 'paid' && (
            <p className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-800"><Banknote className="h-4 w-4" /> Collect {money(o.total_pence)} cash</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            {o.lat != null && o.lng != null && <a className="btn-secondary" href={directionsUrl(o.lat, o.lng)} target="_blank" rel="noreferrer"><Navigation className="h-4 w-4" /> Navigate</a>}
            {o.customer_phone && <a className="btn-secondary" href={`tel:${o.customer_phone}`}><Phone className="h-4 w-4" /> {o.customer_name?.split(' ')[0] ?? 'Call'}</a>}
          </div>
          {o.status !== 'out_for_delivery'
            ? <button className="btn-primary w-full py-3 text-base" onClick={() => move(o, 'out_for_delivery')}>Picked up · start delivery</button>
            : <button className="btn-primary w-full py-3 text-base" onClick={() => move(o, 'completed')}>Mark delivered</button>}
        </article>
      ))}
    </div>
  );
}
