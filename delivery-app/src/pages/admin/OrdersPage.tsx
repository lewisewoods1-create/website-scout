import { useCallback, useEffect, useRef, useState } from 'react';
import { Banknote, Bell, BellOff, CreditCard, MapPin, Navigation, Phone, Store } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { clock, money, statusLabel, timeAgo } from '@/lib/format';
import { directionsUrl } from '@/lib/geo';
import type { Order, OrderStatus, Profile } from '@/lib/types';
import { StatusBadge } from '@/components/StatusBadge';
import { Empty, PageSpinner, useToast } from '@/components/ui';
import { PageHeader } from './AdminLayout';

const COLUMNS: { status: OrderStatus; title: string }[] = [
  { status: 'placed', title: 'New' },
  { status: 'accepted', title: 'Accepted' },
  { status: 'preparing', title: 'Preparing' },
  { status: 'out_for_delivery', title: 'Out / ready' },
];

const NEXT: Partial<Record<OrderStatus, OrderStatus>> = {
  placed: 'accepted',
  accepted: 'preparing',
  preparing: 'out_for_delivery',
  out_for_delivery: 'completed',
};

function chime() {
  try {
    const ctx = new AudioContext();
    [0, 0.18].forEach((t, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = i ? 1320 : 880;
      g.gain.setValueAtTime(0.25, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.35);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.4);
    });
  } catch { /* audio blocked until first interaction */ }
}

export function OrdersPage() {
  const toast = useToast();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [drivers, setDrivers] = useState<Profile[]>([]);
  const [history, setHistory] = useState<Order[]>([]);
  const [sound, setSound] = useState(true);
  const seen = useRef<Set<string> | null>(null);
  const soundRef = useRef(sound);
  soundRef.current = sound;

  const load = useCallback(async () => {
    const { data } = await supabase.from('orders').select('*, order_items(*)')
      .in('status', ['placed', 'accepted', 'preparing', 'out_for_delivery'])
      .order('created_at', { ascending: true });
    const list = (data ?? []) as Order[];
    const newIds = list.filter((o) => o.status === 'placed').map((o) => o.id);
    if (seen.current && newIds.some((id) => !seen.current!.has(id))) {
      if (soundRef.current) chime();
      if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
        new Notification('New order', { body: 'A new order is waiting to be accepted' });
      }
    }
    seen.current = new Set(newIds);
    setOrders(list);
  }, []);

  const loadHistory = useCallback(async () => {
    const { data } = await supabase.from('orders').select('*').in('status', ['completed', 'cancelled'])
      .order('updated_at', { ascending: false }).limit(15);
    setHistory((data ?? []) as Order[]);
  }, []);

  useEffect(() => {
    load();
    loadHistory();
    supabase.from('profiles').select('*').eq('role', 'driver').order('full_name').then(({ data }) => setDrivers((data ?? []) as Profile[]));
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission();
    const ch = supabase.channel('orders-board')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => { load(); loadHistory(); })
      .subscribe();
    // Belt and braces in case the realtime socket drops on a flaky shop Wi-Fi.
    const t = setInterval(load, 30000);
    return () => { supabase.removeChannel(ch); clearInterval(t); };
  }, [load, loadHistory]);

  const move = async (o: Order, status: OrderStatus) => {
    if (status === 'cancelled' && !confirm(`Cancel order #${o.order_number}?${o.payment_status === 'paid' && o.payment_method === 'card' ? '\n\nRemember to refund the card payment in Stripe.' : ''}`)) return;
    const { error } = await supabase.rpc('update_order_status', { p_order_id: o.id, p_status: status });
    if (error) return toast(error.message, 'error');
    load();
  };

  const assign = async (o: Order, driverId: string) => {
    const { error } = await supabase.rpc('assign_driver', { p_order_id: o.id, p_driver_id: driverId || null });
    if (error) return toast(error.message, 'error');
    toast(driverId ? 'Driver assigned' : 'Driver removed');
    load();
  };

  if (!orders) return <PageSpinner />;

  return (
    <>
      <PageHeader title="Orders" sub="Live. New orders chime and appear automatically.">
        <button className="btn-secondary btn-sm" onClick={() => { setSound(!sound); if (!sound) chime(); }}>
          {sound ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />} Sound {sound ? 'on' : 'off'}
        </button>
      </PageHeader>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const list = orders.filter((o) => o.status === col.status);
          return (
            <section key={col.status} className="min-w-0">
              <h2 className="mb-2 flex items-center justify-between px-1 text-sm font-bold">
                {col.title}<span className="chip bg-stone-200 text-stone-700">{list.length}</span>
              </h2>
              <div className="space-y-3">
                {list.length === 0 && <div className="rounded-2xl border-2 border-dashed border-stone-200 p-6 text-center text-xs text-stone-400">Nothing here</div>}
                {list.map((o) => (
                  <OrderCard key={o.id} o={o} drivers={drivers} onMove={move} onAssign={assign} />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <h2 className="mb-3 mt-10 text-lg font-bold">Recently finished</h2>
      {history.length === 0 ? <Empty title="No finished orders yet" /> : (
        <div className="card divide-y">
          {history.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <b>#{o.order_number}</b>
              <span className="text-stone-500">{o.customer_name}</span>
              <StatusBadge status={o.status} fulfilment={o.fulfilment} />
              <span className="ml-auto tabular-nums">{money(o.total_pence)}</span>
              <span className="w-16 text-right text-xs text-stone-400">{timeAgo(o.created_at)}</span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function OrderCard({ o, drivers, onMove, onAssign }: {
  o: Order; drivers: Profile[];
  onMove: (o: Order, s: OrderStatus) => void;
  onAssign: (o: Order, driverId: string) => void;
}) {
  const next = NEXT[o.status];
  const late = Date.now() - new Date(o.placed_at ?? o.created_at).getTime() > 45 * 60000;
  return (
    <article className={`card space-y-3 p-4 ${o.status === 'placed' ? 'ring-2 ring-amber-400' : ''}`}>
      <header className="flex items-start justify-between gap-2">
        <div>
          <p className="font-extrabold">#{o.order_number}</p>
          <p className={`text-xs ${late ? 'font-semibold text-red-600' : 'text-stone-500'}`}>{clock(o.placed_at ?? o.created_at)} · {timeAgo(o.placed_at ?? o.created_at)}</p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className={`chip ${o.fulfilment === 'delivery' ? 'bg-violet-100 text-violet-800' : 'bg-stone-100 text-stone-700'}`}>
            {o.fulfilment === 'delivery' ? <MapPin className="h-3 w-3" /> : <Store className="h-3 w-3" />}{o.fulfilment}
          </span>
          <span className={`chip ${o.payment_status === 'paid' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
            {o.payment_method === 'card' ? <CreditCard className="h-3 w-3" /> : <Banknote className="h-3 w-3" />}
            {o.payment_status === 'paid' ? 'Paid' : `Collect ${money(o.total_pence)}`}
          </span>
        </div>
      </header>

      <ul className="space-y-0.5 text-sm">
        {o.order_items?.map((i) => <li key={i.id}><b>{i.quantity}×</b> {i.name}</li>)}
      </ul>
      {o.notes && <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900">“{o.notes}”</p>}

      <div className="space-y-1 border-t pt-2 text-xs text-stone-600">
        <p className="font-semibold text-stone-800">{o.customer_name}</p>
        {o.customer_phone && <a href={`tel:${o.customer_phone}`} className="flex items-center gap-1 hover:text-brand"><Phone className="h-3 w-3" />{o.customer_phone}</a>}
        {o.fulfilment === 'delivery' && (
          <>
            <p>{o.address_line1}{o.address_line2 ? `, ${o.address_line2}` : ''}, {o.postcode} · {o.distance_miles} mi</p>
            {o.lat != null && o.lng != null && (
              <a href={directionsUrl(o.lat, o.lng)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-brand"><Navigation className="h-3 w-3" />Directions</a>
            )}
          </>
        )}
      </div>

      {o.fulfilment === 'delivery' && o.status !== 'placed' && (
        <select className="input py-2 text-xs" value={o.driver_id ?? ''} onChange={(e) => onAssign(o, e.target.value)}>
          <option value="">{drivers.length ? 'Assign driver…' : 'No drivers yet (add in Team)'}</option>
          {drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name ?? d.email}</option>)}
        </select>
      )}

      <div className="flex gap-2">
        {next && (
          <button className="btn-primary btn-sm flex-1 py-2" onClick={() => onMove(o, next)}>
            {o.status === 'placed' ? 'Accept' : statusLabel(next, o.fulfilment)}
          </button>
        )}
        <button className="btn-ghost btn-sm text-red-600" onClick={() => onMove(o, 'cancelled')}>Cancel</button>
      </div>
    </article>
  );
}
