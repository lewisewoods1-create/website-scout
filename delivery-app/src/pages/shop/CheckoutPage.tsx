import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Banknote, Bike, CreditCard, Gift, Store } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { startCardPayment } from '@/lib/payments';
import { money } from '@/lib/format';
import type { Address, Fulfilment, Order, PaymentMethod, Quote, Reward } from '@/lib/types';
import { useCart } from '@/context/CartContext';
import { useStore } from '@/context/StoreContext';
import { useAuth } from '@/context/AuthContext';
import { AddressPicker } from '@/components/AddressPicker';
import { PageSpinner, Spinner, useToast } from '@/components/ui';

export function CheckoutPage() {
  const { store } = useStore();
  const { profile, refreshProfile } = useAuth();
  const cart = useCart();
  const nav = useNavigate();
  const toast = useToast();

  const [fulfilment, setFulfilment] = useState<Fulfilment>('delivery');
  const [address, setAddress] = useState<Address | null>(null);
  const [saveAddress, setSaveAddress] = useState(true);
  const [saved, setSaved] = useState<Address[]>([]);
  const [name, setName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [notes, setNotes] = useState('');
  const [payment, setPayment] = useState<PaymentMethod>('card');
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [rewardId, setRewardId] = useState<string | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [placing, setPlacing] = useState(false);

  useEffect(() => {
    if (!store) return;
    if (!store.delivery_enabled) setFulfilment('collection');
    if (!store.card_enabled) setPayment('cash');
  }, [store]);

  useEffect(() => {
    supabase.from('addresses').select('*').order('created_at', { ascending: false }).limit(5)
      .then(({ data }) => {
        const list = (data ?? []) as Address[];
        setSaved(list);
        if (list[0]) { setAddress(list[0]); setSaveAddress(false); }
      });
    supabase.from('rewards').select('*').eq('is_active', true).order('points_cost')
      .then(({ data }) => setRewards((data ?? []) as Reward[]));
  }, []);

  useEffect(() => { if (profile) { setName((n) => n || profile.full_name || ''); setPhone((p) => p || profile.phone || ''); } }, [profile]);

  const items = useMemo(() => cart.lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity })), [cart.lines]);

  // Live server-side quote: the exact numbers place_order will charge.
  useEffect(() => {
    if (!items.length) return;
    setQuoting(true);
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('quote_order', {
        p_items: items,
        p_fulfilment: fulfilment,
        p_lat: fulfilment === 'delivery' ? address?.lat ?? null : null,
        p_lng: fulfilment === 'delivery' ? address?.lng ?? null : null,
        p_reward_id: rewardId,
      });
      setQuote(data as Quote);
      setQuoting(false);
    }, 250);
    return () => clearTimeout(t);
  }, [items, fulfilment, address?.lat, address?.lng, rewardId]);

  if (!store) return <PageSpinner />;
  if (!cart.lines.length) {
    return (
      <div className="py-20 text-center">
        <p className="text-lg font-semibold">Your basket is empty</p>
        <Link to="/" className="btn-primary mt-4">Browse the menu</Link>
      </div>
    );
  }

  const missingAddress = fulfilment === 'delivery' && (!address || !address.line1.trim());
  const canPlace = quote?.ok && !missingAddress && name.trim() && phone.trim() && !placing && !quoting;

  const place = async () => {
    setPlacing(true);
    try {
      const { data, error } = await supabase.rpc('place_order', {
        p_items: items,
        p_fulfilment: fulfilment,
        p_payment_method: payment,
        p_address: fulfilment === 'delivery' && address
          ? { ...address, save: saveAddress && !address.id, label: address.label ?? null }
          : null,
        p_notes: notes,
        p_reward_id: rewardId,
        p_customer_name: name,
        p_customer_phone: phone,
      });
      if (error) throw new Error(error.message);
      const order = data as Order;
      cart.clear();
      refreshProfile();
      if (payment === 'card') await startCardPayment(order.id);
      else nav(`/orders/${order.id}`);
    } catch (e) {
      toast((e as Error).message, 'error');
      setPlacing(false);
    }
  };

  const Option = ({ on, onClick, icon, title, sub, disabled }: {
    on: boolean; onClick: () => void; icon: React.ReactNode; title: string; sub?: string; disabled?: boolean;
  }) => (
    <button type="button" disabled={disabled} onClick={onClick}
      className={`card flex flex-1 items-center gap-3 p-3.5 text-left transition disabled:opacity-40 ${on ? 'ring-2 ring-brand' : ''}`}>
      <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${on ? 'bg-brand text-brand-fg' : 'bg-stone-100 text-stone-500'}`}>{icon}</span>
      <span><span className="block text-sm font-semibold">{title}</span>{sub && <span className="block text-xs text-stone-500">{sub}</span>}</span>
    </button>
  );

  return (
    <div className="grid gap-6 py-6 lg:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        <h1 className="text-2xl font-extrabold tracking-tight">Checkout</h1>

        <section className="space-y-3">
          <h2 className="label">How would you like it?</h2>
          <div className="flex gap-3">
            <Option on={fulfilment === 'delivery'} onClick={() => setFulfilment('delivery')} disabled={!store.delivery_enabled}
              icon={<Bike className="h-5 w-5" />} title="Delivery" sub={`Our own drivers · ~${store.prep_time_minutes + 15} min`} />
            <Option on={fulfilment === 'collection'} onClick={() => setFulfilment('collection')} disabled={!store.collection_enabled}
              icon={<Store className="h-5 w-5" />} title="Collection" sub={`Ready in ~${store.prep_time_minutes} min`} />
          </div>
        </section>

        {fulfilment === 'delivery' ? (
          <section className="space-y-3">
            <h2 className="label">Delivery address</h2>
            <AddressPicker
              store={{ lat: store.lat, lng: store.lng, radiusMiles: Number(store.max_delivery_miles), color: store.primary_color }}
              value={address} onChange={setAddress} saved={saved} />
            {address && !address.id && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} /> Save this address for next time
              </label>
            )}
          </section>
        ) : (
          <section className="card p-4 text-sm">
            <p className="font-semibold">Collect from</p>
            <p className="text-stone-600">{store.address_line ?? store.name}{store.postcode ? `, ${store.postcode}` : ''}</p>
          </section>
        )}

        <section className="grid gap-3 sm:grid-cols-2">
          <div><span className="label">Name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" /></div>
          <div><span className="label">Mobile</span><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" autoComplete="tel" /></div>
          <div className="sm:col-span-2">
            <span className="label">Notes for the kitchen or driver</span>
            <textarea className="input min-h-[72px]" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Allergies, gate code, leave in porch…" />
          </div>
        </section>

        {store.points_enabled && rewards.length > 0 && (
          <section className="space-y-3">
            <h2 className="label flex items-center gap-1.5"><Gift className="h-3.5 w-3.5" /> Rewards · you have {profile?.points_balance ?? 0} pts</h2>
            <div className="flex flex-wrap gap-2">
              {rewards.map((r) => {
                const afford = (profile?.points_balance ?? 0) >= r.points_cost;
                const on = rewardId === r.id;
                return (
                  <button key={r.id} type="button" disabled={!afford} onClick={() => setRewardId(on ? null : r.id)}
                    className={`chip px-3 py-1.5 text-sm ring-1 disabled:opacity-40 ${on ? 'bg-brand text-brand-fg ring-brand' : 'bg-white ring-stone-200'}`}>
                    {r.name} · {r.points_cost} pts
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="space-y-3">
          <h2 className="label">Payment</h2>
          <div className="flex gap-3">
            <Option on={payment === 'card'} onClick={() => setPayment('card')} disabled={!store.card_enabled}
              icon={<CreditCard className="h-5 w-5" />} title="Card" sub="Apple Pay, Google Pay, cards" />
            <Option on={payment === 'cash'} onClick={() => setPayment('cash')} disabled={!store.cash_enabled}
              icon={<Banknote className="h-5 w-5" />} title="Cash" sub={fulfilment === 'delivery' ? 'Pay the driver' : 'Pay on collection'} />
          </div>
        </section>
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <div className="card space-y-3 p-5">
          <h2 className="font-bold">Order summary</h2>
          <ul className="space-y-1.5 text-sm">
            {cart.lines.map((l) => (
              <li key={l.product_id} className="flex justify-between gap-3">
                <span className="text-stone-600">{l.quantity}× {l.name}</span><span>{money(l.price_pence * l.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="space-y-1.5 border-t pt-3 text-sm">
            <Row label="Subtotal" value={quote ? money(quote.subtotal_pence) : '…'} />
            {quote && quote.discount_pence > 0 && <Row label="Reward" value={`−${money(quote.discount_pence)}`} accent />}
            {fulfilment === 'delivery' && (
              <Row label={`Delivery${quote?.distance_miles != null ? ` · ${quote.distance_miles} mi` : ''}`}
                value={!address ? 'Add address' : quote ? (quote.delivery_fee_pence ? money(quote.delivery_fee_pence) : 'Free') : '…'} />
            )}
          </div>
          <div className="flex items-center justify-between border-t pt-3 text-lg font-extrabold">
            <span>Total</span>
            <span className="flex items-center gap-2">{quoting && <Spinner className="h-4 w-4" />}{quote ? money(quote.total_pence) : '…'}</span>
          </div>
          {store.points_enabled && quote && quote.points_to_earn > 0 && (
            <p className="text-xs text-stone-500">You'll earn <b>{quote.points_to_earn} points</b> when this order is completed.</p>
          )}
          {quote && !quote.ok && (
            <ul className="space-y-1 rounded-xl bg-red-50 p-3 text-xs text-red-700">
              {quote.errors.filter((e) => !(e === 'Choose a delivery address' && !address)).map((e) => <li key={e}>{e}</li>)}
              {fulfilment === 'delivery' && !address && <li>Choose a delivery address</li>}
            </ul>
          )}
          <button className="btn-primary w-full py-3 text-base" disabled={!canPlace} onClick={place}>
            {placing ? <Spinner className="h-5 w-5 text-current" /> : payment === 'card' ? 'Pay and place order' : 'Place order'}
          </button>
        </div>
      </aside>
    </div>
  );
}

const Row = ({ label, value, accent }: { label: string; value: string; accent?: boolean }) => (
  <div className={`flex justify-between ${accent ? 'font-semibold text-brand' : ''}`}><span className={accent ? '' : 'text-stone-600'}>{label}</span><span>{value}</span></div>
);
