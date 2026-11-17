import { useCallback, useEffect, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { fromPence, money, toPence } from '@/lib/format';
import type { Reward } from '@/lib/types';
import { useStore } from '@/context/StoreContext';
import { useAuth, isOwnerRole } from '@/context/AuthContext';
import { Field, Modal, Toggle, useToast } from '@/components/ui';
import { PageHeader } from './AdminLayout';

export function RewardsPage() {
  const { store, reload } = useStore();
  const { profile } = useAuth();
  const toast = useToast();
  const owner = isOwnerRole(profile?.role);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [draft, setDraft] = useState<(Partial<Reward> & { discount: string }) | null>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetNote, setResetNote] = useState('');
  const [stats, setStats] = useState({ outstanding: 0, members: 0 });

  const load = useCallback(async () => {
    const { data } = await supabase.from('rewards').select('*').order('points_cost');
    setRewards((data ?? []) as Reward[]);
    const { data: p } = await supabase.from('profiles').select('points_balance').gt('points_balance', 0);
    setStats({ outstanding: (p ?? []).reduce((n, r) => n + r.points_balance, 0), members: p?.length ?? 0 });
  }, []);
  useEffect(() => { load(); }, [load]);

  const setStore = async (patch: Record<string, unknown>) => {
    const { error } = await supabase.from('store_settings').update(patch).eq('id', 1);
    if (error) return toast(error.message, 'error');
    await reload();
    toast('Saved');
  };

  const save = async () => {
    if (!draft) return;
    const row = { name: draft.name, description: draft.description, points_cost: Number(draft.points_cost), discount_pence: toPence(draft.discount), is_active: draft.is_active ?? true };
    if (!row.name || !row.points_cost || !row.discount_pence) return toast('Name, points and discount are required', 'error');
    const { error } = draft.id ? await supabase.from('rewards').update(row).eq('id', draft.id) : await supabase.from('rewards').insert(row);
    if (error) return toast(error.message, 'error');
    setDraft(null);
    load();
  };

  const resetAll = async () => {
    const { data, error } = await supabase.rpc('reset_points', { p_user_id: null, p_note: resetNote || 'Points reset' });
    if (error) return toast(error.message, 'error');
    toast(`Reset points for ${data} customers`);
    setResetOpen(false);
    setResetNote('');
    load();
  };

  // Rough liability: what outstanding points are worth if all redeemed at the best rate.
  const bestRate = rewards.filter((r) => r.is_active).reduce((m, r) => Math.max(m, r.discount_pence / r.points_cost), 0);

  return (
    <>
      <PageHeader title="Points & rewards" sub="Customers earn points on completed orders and spend them on rewards at checkout.">
        <button className="btn-primary" onClick={() => setDraft({ discount: '', is_active: true })}><Plus className="h-4 w-4" /> New reward</button>
      </PageHeader>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="card p-4"><p className="text-xs font-semibold uppercase text-stone-500">Points outstanding</p><p className="mt-1 text-2xl font-extrabold">{stats.outstanding.toLocaleString()}</p></div>
        <div className="card p-4"><p className="text-xs font-semibold uppercase text-stone-500">Customers holding points</p><p className="mt-1 text-2xl font-extrabold">{stats.members}</p></div>
        <div className="card p-4"><p className="text-xs font-semibold uppercase text-stone-500">Max liability</p><p className="mt-1 text-2xl font-extrabold">{money(Math.round(stats.outstanding * bestRate))}</p><p className="text-xs text-stone-500">If every point were redeemed today</p></div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-2 font-bold">Earning rules</h2>
          {store && (
            <div className="space-y-3">
              <Toggle label="Loyalty points on" hint="Off hides points everywhere and pauses earning and spending" checked={store.points_enabled} onChange={(v) => setStore({ points_enabled: v })} />
              <Field label="Points per £1 spent" hint="Based on the amount after any reward discount, excluding delivery">
                <input className="input w-28" type="number" min={0} defaultValue={store.points_per_pound}
                  onBlur={(e) => Number(e.target.value) !== store.points_per_pound && setStore({ points_per_pound: Number(e.target.value) })} />
              </Field>
              {bestRate > 0 && <p className="text-xs text-stone-500">Effective cash-back: {((bestRate * store.points_per_pound)).toFixed(1)}% at the best reward.</p>}
            </div>
          )}
          {owner && (
            <div className="mt-6 rounded-xl bg-red-50 p-4">
              <p className="text-sm font-semibold text-red-800">Reset everyone's points</p>
              <p className="mt-0.5 text-xs text-red-700">Sets all balances to zero, e.g. at the end of a season. Each reset is recorded in customers' history. Lifetime totals are kept.</p>
              <button className="btn-danger btn-sm mt-3" onClick={() => setResetOpen(true)}><RotateCcw className="h-3.5 w-3.5" /> Reset all points</button>
            </div>
          )}
        </section>

        <section className="card divide-y">
          <h2 className="p-5 pb-3 font-bold">Rewards</h2>
          {rewards.length === 0 && <p className="p-5 text-sm text-stone-500">No rewards yet.</p>}
          {rewards.map((r) => (
            <button key={r.id} className="flex w-full items-center gap-3 p-4 text-left hover:bg-stone-50" onClick={() => setDraft({ ...r, discount: fromPence(r.discount_pence) })}>
              <div className="flex-1">
                <p className={`font-semibold ${r.is_active ? '' : 'text-stone-400 line-through'}`}>{r.name}</p>
                <p className="text-xs text-stone-500">{r.points_cost} pts → {money(r.discount_pence)} off</p>
              </div>
              <span className="chip bg-stone-100 text-stone-600">{r.is_active ? 'Live' : 'Hidden'}</span>
            </button>
          ))}
        </section>
      </div>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit reward' : 'New reward'}>
        {draft && (
          <div className="space-y-3">
            <Field label="Name"><input className="input" value={draft.name ?? ''} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="£5 off" /></Field>
            <Field label="Description"><input className="input" value={draft.description ?? ''} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Points cost"><input className="input" type="number" min={1} value={draft.points_cost ?? ''} onChange={(e) => setDraft({ ...draft, points_cost: Number(e.target.value) })} /></Field>
              <Field label="Discount (£)"><input className="input" inputMode="decimal" value={draft.discount} onChange={(e) => setDraft({ ...draft, discount: e.target.value })} /></Field>
            </div>
            <Toggle label="Available" checked={draft.is_active ?? true} onChange={(v) => setDraft({ ...draft, is_active: v })} />
            <div className="flex gap-2 pt-2">
              {draft.id && <button className="btn-ghost text-red-600" onClick={async () => {
                const { error } = await supabase.from('rewards').delete().eq('id', draft.id!);
                if (error) return toast('Used on past orders, so it can only be hidden', 'error');
                setDraft(null); load();
              }}><Trash2 className="h-4 w-4" /></button>}
              <button className="btn-primary ml-auto" onClick={save}>Save</button>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={resetOpen} onClose={() => setResetOpen(false)} title="Reset all points?">
        <p className="text-sm text-stone-600">This sets {stats.members} customers' balances ({stats.outstanding.toLocaleString()} points) to zero. It can't be undone in one click.</p>
        <Field label="Reason shown to customers"><input className="input mt-3" value={resetNote} onChange={(e) => setResetNote(e.target.value)} placeholder="New season, fresh start" /></Field>
        <div className="mt-4 flex justify-end gap-2">
          <button className="btn-secondary" onClick={() => setResetOpen(false)}>Cancel</button>
          <button className="btn-danger" onClick={resetAll}>Reset everyone</button>
        </div>
      </Modal>
    </>
  );
}
