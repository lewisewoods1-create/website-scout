import { useEffect, useState } from 'react';
import { CreditCard, ExternalLink, MapPin } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { fromPence, money, toPence } from '@/lib/format';
import { searchAddress } from '@/lib/geo';
import type { DayKey, OpeningHours, PlatformSettings, StoreSettings } from '@/lib/types';
import { useStore } from '@/context/StoreContext';
import { Field, PageSpinner, Spinner, Toggle, useToast } from '@/components/ui';
import { ImageInput } from '@/components/ImageInput';
import { PageHeader } from './AdminLayout';

const DAYS: { key: DayKey; label: string }[] = [
  { key: 'mon', label: 'Monday' }, { key: 'tue', label: 'Tuesday' }, { key: 'wed', label: 'Wednesday' },
  { key: 'thu', label: 'Thursday' }, { key: 'fri', label: 'Friday' }, { key: 'sat', label: 'Saturday' }, { key: 'sun', label: 'Sunday' },
];

// Money fields are edited as "£" strings and converted on save.
const MONEY_FIELDS = ['min_order_pence', 'delivery_base_fee_pence', 'delivery_per_mile_pence', 'free_delivery_threshold_pence'] as const;
type MoneyKey = (typeof MONEY_FIELDS)[number];

export function SettingsPage() {
  const { store, reload } = useStore();
  const toast = useToast();
  const [s, setS] = useState<StoreSettings | null>(null);
  const [m, setM] = useState<Record<MoneyKey, string>>({} as Record<MoneyKey, string>);
  const [platform, setPlatform] = useState<PlatformSettings | null>(null);
  const [stripe, setStripe] = useState<{ connected: boolean; charges_enabled?: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!store) return;
    setS(store);
    setM(Object.fromEntries(MONEY_FIELDS.map((k) => [k, fromPence(store[k])])) as Record<MoneyKey, string>);
  }, [store]);

  useEffect(() => {
    supabase.from('platform_settings').select('*').eq('id', 1).single().then(({ data }) => setPlatform(data as PlatformSettings));
    supabase.functions.invoke('stripe-connect', { body: { action: 'status' } })
      .then(({ data }) => setStripe(data ?? { connected: false }))
      .catch(() => setStripe({ connected: false }));
  }, []);

  if (!s) return <PageSpinner />;
  const set = <K extends keyof StoreSettings>(k: K, v: StoreSettings[K]) => setS({ ...s, [k]: v });

  const save = async () => {
    setSaving(true);
    const { id: _id, ...rest } = s;
    const patch = {
      ...rest,
      ...Object.fromEntries(MONEY_FIELDS.map((k) => [k, k === 'free_delivery_threshold_pence' && !m[k] ? null : toPence(m[k] ?? '0')])),
    };
    const { error } = await supabase.from('store_settings').update(patch).eq('id', 1);
    setSaving(false);
    if (error) return toast(error.message, 'error');
    await reload();
    toast('Settings saved');
  };

  const locate = async () => {
    setLocating(true);
    try {
      const [hit] = await searchAddress(`${s.address_line ?? ''} ${s.postcode ?? ''}`.trim());
      if (!hit) return toast('Could not find that address. Check the postcode.', 'error');
      setS({ ...s, lat: hit.lat, lng: hit.lng });
      toast(`Pinned to ${hit.label.slice(0, 60)}`);
    } finally {
      setLocating(false);
    }
  };

  const connectStripe = async () => {
    const { data, error } = await supabase.functions.invoke('stripe-connect', { body: { action: 'onboard', return_url: window.location.href } });
    if (error || !data?.url) return toast(data?.error ?? 'Stripe is not configured on the server yet', 'error');
    window.location.href = data.url;
  };

  const setHours = (day: DayKey, slots: { open: string; close: string }[]) => {
    const next: OpeningHours = { ...s.opening_hours, [day]: slots };
    set('opening_hours', next);
  };
  const hoursOn = Object.keys(s.opening_hours ?? {}).length > 0;

  // Example fee at 3 miles so the owner can sanity-check pricing.
  const exampleMiles = 3;
  const exampleFee = toPence(m.delivery_base_fee_pence ?? '0') + Math.ceil(Math.max(exampleMiles - Number(s.delivery_included_miles), 0) * toPence(m.delivery_per_mile_pence ?? '0'));

  return (
    <>
      <PageHeader title="Settings" sub="Changes go live on the shop as soon as you save.">
        <button className="btn-primary" onClick={save} disabled={saving}>{saving ? <Spinner className="h-4 w-4 text-current" /> : 'Save changes'}</button>
      </PageHeader>

      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Branding">
          <Field label="Shop name"><input className="input" value={s.name} onChange={(e) => set('name', e.target.value)} /></Field>
          <Field label="Tagline"><input className="input" value={s.tagline ?? ''} onChange={(e) => set('tagline', e.target.value)} /></Field>
          <Field label="Brand colour">
            <div className="flex items-center gap-3">
              <input type="color" className="h-10 w-14 cursor-pointer rounded-lg" value={s.primary_color} onChange={(e) => set('primary_color', e.target.value)} />
              <input className="input w-32 font-mono" value={s.primary_color} onChange={(e) => set('primary_color', e.target.value)} />
              <span className="rounded-lg px-3 py-2 text-xs font-semibold text-white" style={{ background: s.primary_color }}>Preview</span>
            </div>
          </Field>
          <div className="flex gap-6">
            <div><span className="label">Logo</span><ImageInput value={s.logo_url} onChange={(u) => set('logo_url', u)} folder="branding" className="h-20 w-20" /></div>
            <div className="flex-1"><span className="label">Banner image</span><ImageInput value={s.hero_image_url} onChange={(u) => set('hero_image_url', u)} folder="branding" className="h-20 w-full" /></div>
          </div>
        </Section>

        <Section title="Location & contact">
          <div className="grid grid-cols-[1fr_140px] gap-3">
            <Field label="Address"><input className="input" value={s.address_line ?? ''} onChange={(e) => set('address_line', e.target.value)} /></Field>
            <Field label="Postcode"><input className="input" value={s.postcode ?? ''} onChange={(e) => set('postcode', e.target.value.toUpperCase())} /></Field>
          </div>
          <div className="flex items-center gap-3 rounded-xl bg-stone-50 p-3 text-xs text-stone-600">
            <MapPin className="h-4 w-4 shrink-0" />
            <span className="flex-1">Delivery distances are measured from {s.lat.toFixed(5)}, {s.lng.toFixed(5)}</span>
            <button className="btn-secondary btn-sm" onClick={locate} disabled={locating}>{locating ? <Spinner className="h-3 w-3" /> : 'Set from address'}</button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Phone"><input className="input" value={s.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
            <Field label="Email"><input className="input" value={s.email ?? ''} onChange={(e) => set('email', e.target.value)} /></Field>
          </div>
        </Section>

        <Section title="Delivery pricing">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Base delivery fee (£)"><input className="input" value={m.delivery_base_fee_pence} onChange={(e) => setM({ ...m, delivery_base_fee_pence: e.target.value })} /></Field>
            <Field label="Miles included in base"><input className="input" type="number" step="0.5" value={s.delivery_included_miles} onChange={(e) => set('delivery_included_miles', Number(e.target.value))} /></Field>
            <Field label="Then per mile (£)"><input className="input" value={m.delivery_per_mile_pence} onChange={(e) => setM({ ...m, delivery_per_mile_pence: e.target.value })} /></Field>
            <Field label="Max delivery radius (miles)"><input className="input" type="number" step="0.5" value={s.max_delivery_miles} onChange={(e) => set('max_delivery_miles', Number(e.target.value))} /></Field>
            <Field label="Minimum order (£)"><input className="input" value={m.min_order_pence} onChange={(e) => setM({ ...m, min_order_pence: e.target.value })} /></Field>
            <Field label="Free delivery over (£)" hint="Leave blank for never"><input className="input" value={m.free_delivery_threshold_pence} onChange={(e) => setM({ ...m, free_delivery_threshold_pence: e.target.value })} /></Field>
          </div>
          <p className="rounded-xl bg-stone-50 p-3 text-xs text-stone-600">Example: an order {exampleMiles} miles away pays <b>{money(exampleFee)}</b> delivery.</p>
          <Field label="Typical prep time (minutes)"><input className="input w-28" type="number" value={s.prep_time_minutes} onChange={(e) => set('prep_time_minutes', Number(e.target.value))} /></Field>
        </Section>

        <Section title="Ordering & payments">
          <div className="divide-y">
            <Toggle label="Taking orders" hint="Master switch. Turn off to pause the shop instantly." checked={s.accepting_orders} onChange={(v) => set('accepting_orders', v)} />
            <Toggle label="Delivery" checked={s.delivery_enabled} onChange={(v) => set('delivery_enabled', v)} />
            <Toggle label="Collection" checked={s.collection_enabled} onChange={(v) => set('collection_enabled', v)} />
            <Toggle label="Card payments" hint="Needs Stripe connected below" checked={s.card_enabled} onChange={(v) => set('card_enabled', v)} />
            <Toggle label="Cash payments" checked={s.cash_enabled} onChange={(v) => set('cash_enabled', v)} />
          </div>
          <div className="rounded-xl bg-stone-50 p-4">
            <div className="flex items-center gap-3">
              <CreditCard className="h-5 w-5 text-stone-500" />
              <div className="flex-1 text-sm">
                <p className="font-semibold">Stripe</p>
                <p className="text-xs text-stone-500">
                  {stripe == null ? 'Checking…' : !stripe.connected ? 'Not connected. Card payments won’t work until you connect.' : stripe.charges_enabled ? 'Connected and taking payments' : 'Connected. Finish Stripe onboarding to start taking payments.'}
                </p>
              </div>
              <button className="btn-secondary btn-sm" onClick={connectStripe}>
                {stripe?.connected ? 'Manage' : 'Connect'} <ExternalLink className="h-3 w-3" />
              </button>
            </div>
            {platform && (
              <p className="mt-3 border-t pt-3 text-xs text-stone-500">
                Platform fee: {platform.fee_percent_of_delivery}% of the delivery fee
                {Number(platform.fee_percent_of_subtotal) > 0 && ` + ${platform.fee_percent_of_subtotal}% of food`}
                {platform.fee_fixed_pence > 0 && ` + ${money(platform.fee_fixed_pence)} per order`}. Deducted automatically on card orders; cash-order fees are billed monthly.
              </p>
            )}
          </div>
        </Section>

        <Section title="Opening hours">
          <Toggle label="Use opening hours" hint="Off = open whenever 'Taking orders' is on"
            checked={hoursOn}
            onChange={(v) => set('opening_hours', v ? Object.fromEntries(DAYS.map((d) => [d.key, [{ open: '11:00', close: '22:00' }]])) : {})} />
          {hoursOn && (
            <div className="space-y-2">
              {DAYS.map((d) => {
                const slots = s.opening_hours[d.key] ?? [];
                const closed = slots.length === 0;
                return (
                  <div key={d.key} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="w-24 font-medium">{d.label}</span>
                    {closed ? <span className="text-stone-400">Closed</span> : slots.map((sl, i) => (
                      <span key={i} className="flex items-center gap-1">
                        <input type="time" className="input w-28 py-1.5" value={sl.open} onChange={(e) => setHours(d.key, slots.map((x, j) => j === i ? { ...x, open: e.target.value } : x))} />
                        –
                        <input type="time" className="input w-28 py-1.5" value={sl.close} onChange={(e) => setHours(d.key, slots.map((x, j) => j === i ? { ...x, close: e.target.value } : x))} />
                      </span>
                    ))}
                    <span className="ml-auto flex gap-1">
                      {slots.length < 2 && <button className="btn-ghost btn-sm" onClick={() => setHours(d.key, [...slots, { open: closed ? '11:00' : '17:00', close: '22:00' }])}>{closed ? 'Open' : '+ split'}</button>}
                      {!closed && <button className="btn-ghost btn-sm" onClick={() => setHours(d.key, slots.slice(0, -1))}>{slots.length === 1 ? 'Close' : '− split'}</button>}
                    </span>
                  </div>
                );
              })}
              <p className="text-xs text-stone-500">Times are {s.timezone}. Closing after midnight isn’t supported yet; use 23:59.</p>
            </div>
          )}
        </Section>
      </div>
    </>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="card space-y-4 p-5"><h2 className="font-bold">{title}</h2>{children}</section>
);
