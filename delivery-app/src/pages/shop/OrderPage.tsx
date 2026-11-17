import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Check, Phone } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { clock, money, statusLabel } from '@/lib/format';
import type { Order, OrderStatus } from '@/lib/types';
import { useStore } from '@/context/StoreContext';
import { useAuth } from '@/context/AuthContext';
import { PageSpinner, Spinner, useToast } from '@/components/ui';
import { startCardPayment } from '@/lib/payments';

const STEPS: OrderStatus[] = ['placed', 'accepted', 'preparing', 'out_for_delivery', 'completed'];

export function OrderPage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { store } = useStore();
  const { refreshProfile } = useAuth();
  const toast = useToast();
  const [order, setOrder] = useState<Order | null>(null);
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (!id) return;
    const load = () => supabase.from('orders').select('*, order_items(*)').eq('id', id).single()
      .then(({ data }) => setOrder(data as Order));
    load();
    // Live updates as the kitchen / driver move the order along.
    const ch = supabase.channel(`order-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` },
        (p) => {
          setOrder((o) => (o ? { ...o, ...(p.new as Order) } : o));
          if ((p.new as Order).status === 'completed') refreshProfile();
        })
      .subscribe();
    // Stripe redirect lands before the webhook sometimes; poll briefly.
    const poll = params.get('paid') ? setInterval(load, 2000) : undefined;
    const stop = poll ? setTimeout(() => clearInterval(poll), 20000) : undefined;
    return () => { supabase.removeChannel(ch); if (poll) clearInterval(poll); if (stop) clearTimeout(stop); };
  }, [id, params, refreshProfile]);

  if (!order) return <PageSpinner />;

  const idx = STEPS.indexOf(order.status);
  const awaitingWebhook = order.status === 'pending_payment' && params.get('paid');

  return (
    <div className="mx-auto max-w-xl space-y-5 py-8">
      <div>
        <p className="text-sm text-stone-500">Order #{order.order_number} · {clock(order.created_at)}</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight">{statusLabel(order.status, order.fulfilment)}</h1>
        {order.status === 'placed' && <p className="mt-1 text-stone-600">The shop has your order and will confirm it shortly.</p>}
        {order.status === 'cancelled' && <p className="mt-1 text-stone-600">This order was cancelled. Any points you used have been returned.</p>}
      </div>

      {order.status === 'pending_payment' && (
        <div className="card space-y-3 p-4">
          {awaitingWebhook ? (
            <p className="flex items-center gap-2 text-sm"><Spinner className="h-4 w-4" /> Confirming your payment…</p>
          ) : (
            <>
              <p className="text-sm">{params.get('cancelled') ? 'Payment was cancelled.' : 'This order hasn’t been paid yet.'}</p>
              <button className="btn-primary w-full" disabled={paying}
                onClick={async () => { setPaying(true); try { await startCardPayment(order.id); } catch (e) { toast((e as Error).message, 'error'); setPaying(false); } }}>
                {paying ? <Spinner className="h-4 w-4 text-current" /> : `Pay ${money(order.total_pence)}`}
              </button>
            </>
          )}
        </div>
      )}

      {idx >= 0 && (
        <ol className="card space-y-0 p-5">
          {STEPS.filter((s) => order.fulfilment === 'delivery' || s !== 'out_for_delivery' || order.status === s).map((s) => {
            const i = STEPS.indexOf(s);
            const done = i <= idx;
            return (
              <li key={s} className="flex items-center gap-3 py-2">
                <span className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-brand text-brand-fg' : 'bg-stone-100 text-stone-400'}`}>
                  {done ? <Check className="h-4 w-4" /> : i + 1}
                </span>
                <span className={done ? 'font-semibold' : 'text-stone-400'}>{statusLabel(s, order.fulfilment)}</span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="card space-y-3 p-5 text-sm">
        {order.fulfilment === 'delivery' ? (
          <p><span className="text-stone-500">Delivering to</span><br /><b>{order.address_line1}</b>{order.address_line2 ? `, ${order.address_line2}` : ''}{order.postcode ? `, ${order.postcode}` : ''}</p>
        ) : (
          <p><span className="text-stone-500">Collect from</span><br /><b>{store?.address_line ?? store?.name}</b></p>
        )}
        <ul className="space-y-1 border-t pt-3">
          {order.order_items?.map((i) => (
            <li key={i.id} className="flex justify-between"><span>{i.quantity}× {i.name}</span><span>{money(i.line_total_pence)}</span></li>
          ))}
        </ul>
        <div className="space-y-1 border-t pt-3">
          {order.discount_pence > 0 && <div className="flex justify-between text-brand"><span>Reward</span><span>−{money(order.discount_pence)}</span></div>}
          {order.fulfilment === 'delivery' && <div className="flex justify-between"><span>Delivery</span><span>{order.delivery_fee_pence ? money(order.delivery_fee_pence) : 'Free'}</span></div>}
          <div className="flex justify-between text-base font-bold"><span>Total</span><span>{money(order.total_pence)}</span></div>
          <p className="text-xs text-stone-500">{order.payment_method === 'card' ? 'Card' : 'Cash'} · {order.payment_status}</p>
        </div>
        {order.points_earned > 0 && (
          <p className="rounded-xl bg-brand/10 px-3 py-2 text-xs">
            {order.status === 'completed' ? `You earned ${order.points_earned} points 🎉` : `${order.points_earned} points will be added when this is ${order.fulfilment === 'delivery' ? 'delivered' : 'collected'}.`}
          </p>
        )}
      </div>

      <div className="flex gap-3">
        {store?.phone && <a href={`tel:${store.phone}`} className="btn-secondary flex-1"><Phone className="h-4 w-4" /> Call the shop</a>}
        <Link to="/" className="btn-secondary flex-1">Back to menu</Link>
      </div>
    </div>
  );
}
