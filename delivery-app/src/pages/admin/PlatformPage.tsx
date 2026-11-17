import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { fromPence, money, toPence } from '@/lib/format';
import type { PlatformSettings } from '@/lib/types';
import { Field, PageSpinner, useToast } from '@/components/ui';
import { PageHeader } from './AdminLayout';

interface StatementRow {
  month: string; orders: number; delivery_fees_pence: number; platform_fees_pence: number;
  card_fees_pence: number | null; cash_fees_pence: number | null;
}

/** Visible only to the 'platform' role: your fee config and earnings. */
export function PlatformPage() {
  const toast = useToast();
  const [p, setP] = useState<PlatformSettings | null>(null);
  const [fixed, setFixed] = useState('');
  const [rows, setRows] = useState<StatementRow[]>([]);

  useEffect(() => {
    supabase.from('platform_settings').select('*').eq('id', 1).single().then(({ data }) => {
      setP(data as PlatformSettings);
      setFixed(fromPence((data as PlatformSettings)?.fee_fixed_pence ?? 0));
    });
    supabase.rpc('platform_fee_statement', { p_months: 12 }).then(({ data }) => setRows((data ?? []) as StatementRow[]));
  }, []);

  if (!p) return <PageSpinner />;

  const save = async () => {
    const { error } = await supabase.from('platform_settings').update({
      fee_percent_of_delivery: Number(p.fee_percent_of_delivery),
      fee_percent_of_subtotal: Number(p.fee_percent_of_subtotal),
      fee_fixed_pence: toPence(fixed),
      stripe_connected_account_id: p.stripe_connected_account_id || null,
    }).eq('id', 1);
    if (error) return toast(error.message, 'error');
    toast('Platform fees saved. Applies to new orders only.');
  };

  const total = rows.reduce((n, r) => n + Number(r.platform_fees_pence ?? 0), 0);
  const cashOwed = rows.reduce((n, r) => n + Number(r.cash_fees_pence ?? 0), 0);
  // Example on a typical £25 order with £3 delivery
  const ex = Math.round(300 * p.fee_percent_of_delivery / 100) + Math.round(2500 * p.fee_percent_of_subtotal / 100) + toPence(fixed);

  return (
    <>
      <PageHeader title="Platform fees" sub="Your cut. Only you can see or change this page." >
        <button className="btn-primary" onClick={save}>Save</button>
      </PageHeader>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs font-semibold uppercase text-stone-500">Earned (12 months)</p><p className="mt-1 text-2xl font-extrabold">{money(total)}</p></div>
        <div className="card p-4"><p className="text-xs font-semibold uppercase text-stone-500">Of which cash orders</p><p className="mt-1 text-2xl font-extrabold">{money(cashOwed)}</p><p className="text-xs text-stone-500">Not auto-collected: invoice these</p></div>
        <div className="card p-4"><p className="text-xs font-semibold uppercase text-stone-500">Per typical order</p><p className="mt-1 text-2xl font-extrabold">{money(ex)}</p><p className="text-xs text-stone-500">£25 food + £3 delivery</p></div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card space-y-4 p-5">
          <h2 className="font-bold">Fee rules</h2>
          <div className="grid grid-cols-3 gap-3">
            <Field label="% of delivery fee"><input className="input" type="number" step="0.5" value={p.fee_percent_of_delivery} onChange={(e) => setP({ ...p, fee_percent_of_delivery: Number(e.target.value) })} /></Field>
            <Field label="% of food"><input className="input" type="number" step="0.1" value={p.fee_percent_of_subtotal} onChange={(e) => setP({ ...p, fee_percent_of_subtotal: Number(e.target.value) })} /></Field>
            <Field label="Fixed per order (£)"><input className="input" value={fixed} onChange={(e) => setFixed(e.target.value)} /></Field>
          </div>
          <Field label="Stripe connected account" hint="Set automatically when the owner connects Stripe">
            <input className="input font-mono text-xs" value={p.stripe_connected_account_id ?? ''} onChange={(e) => setP({ ...p, stripe_connected_account_id: e.target.value })} placeholder="acct_…" />
          </Field>
        </section>

        <section className="card overflow-x-auto">
          <h2 className="p-5 pb-2 font-bold">Monthly statement</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-stone-500"><tr><th className="p-3">Month</th><th className="p-3 text-right">Orders</th><th className="p-3 text-right">Delivery fees</th><th className="p-3 text-right">Your fee</th><th className="p-3 text-right">Cash (invoice)</th></tr></thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.month}>
                  <td className="p-3">{new Date(r.month).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</td>
                  <td className="p-3 text-right tabular-nums">{r.orders}</td>
                  <td className="p-3 text-right tabular-nums">{money(Number(r.delivery_fees_pence))}</td>
                  <td className="p-3 text-right font-semibold tabular-nums">{money(Number(r.platform_fees_pence))}</td>
                  <td className="p-3 text-right tabular-nums">{money(Number(r.cash_fees_pence ?? 0))}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-stone-500">No completed orders yet</td></tr>}
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}
