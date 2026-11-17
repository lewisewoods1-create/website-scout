import { useCallback, useEffect, useState } from 'react';
import { Download, RotateCcw } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { timeAgo } from '@/lib/format';
import type { Profile } from '@/lib/types';
import { Field, Modal, PageSpinner, useToast } from '@/components/ui';
import { PageHeader } from './AdminLayout';

export function CustomersPage() {
  const toast = useToast();
  const [rows, setRows] = useState<Profile[] | null>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Profile | null>(null);
  const [delta, setDelta] = useState('');
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    let query = supabase.from('profiles').select('*').eq('role', 'customer').order('created_at', { ascending: false }).limit(200);
    const term = q.trim().replace(/[,()]/g, '');
    if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%,phone.ilike.%${term}%`);
    const { data } = await query;
    setRows((data ?? []) as Profile[]);
  }, [q]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const adjust = async () => {
    if (!sel) return;
    const n = parseInt(delta, 10);
    if (!n) return toast('Enter a number, e.g. 50 or -20', 'error');
    const { error } = await supabase.rpc('adjust_points', { p_user_id: sel.id, p_delta: n, p_note: note || null });
    if (error) return toast(error.message, 'error');
    toast('Points updated');
    setSel(null); setDelta(''); setNote('');
    load();
  };

  const reset = async (p: Profile) => {
    if (!confirm(`Reset ${p.full_name ?? p.email}'s ${p.points_balance} points to zero?`)) return;
    const { error } = await supabase.rpc('reset_points', { p_user_id: p.id, p_note: 'Reset by staff' });
    if (error) return toast(error.message, 'error');
    setSel(null);
    load();
  };

  const exportCsv = () => {
    const opted = (rows ?? []).filter((r) => r.marketing_opt_in);
    const csv = ['name,email,phone,points,lifetime_points,joined', ...opted.map((r) =>
      [r.full_name, r.email, r.phone, r.points_balance, r.lifetime_points, r.created_at.slice(0, 10)]
        .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'marketing-opt-ins.csv';
    a.click();
  };

  return (
    <>
      <PageHeader title="Customers" sub="Everyone with an account. Search by name, email or phone.">
        <input className="input w-56" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn-secondary" onClick={exportCsv} title="Customers who opted in to marketing"><Download className="h-4 w-4" /> Opt-ins CSV</button>
      </PageHeader>
      {!rows ? <PageSpinner /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-stone-500">
              <tr><th className="p-3">Customer</th><th className="p-3">Phone</th><th className="p-3 text-right">Points</th><th className="p-3 text-right">Lifetime</th><th className="p-3">Joined</th><th className="p-3">Marketing</th></tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-stone-50" onClick={() => setSel(r)}>
                  <td className="p-3"><p className="font-semibold">{r.full_name ?? '—'}</p><p className="text-xs text-stone-500">{r.email}</p></td>
                  <td className="p-3">{r.phone}</td>
                  <td className="p-3 text-right font-semibold tabular-nums">{r.points_balance}</td>
                  <td className="p-3 text-right tabular-nums text-stone-500">{r.lifetime_points}</td>
                  <td className="p-3 text-stone-500">{timeAgo(r.created_at)}</td>
                  <td className="p-3">{r.marketing_opt_in ? '✓' : ''}</td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={6} className="p-8 text-center text-stone-500">No customers found</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={!!sel} onClose={() => setSel(null)} title={sel?.full_name ?? sel?.email ?? 'Customer'}>
        {sel && (
          <div className="space-y-4">
            <p className="text-sm text-stone-600">{sel.email} · {sel.phone}<br /><b>{sel.points_balance}</b> points now, {sel.lifetime_points} lifetime</p>
            <div className="grid grid-cols-[120px_1fr] gap-3">
              <Field label="Add / remove"><input className="input" value={delta} onChange={(e) => setDelta(e.target.value)} placeholder="+50 or -20" /></Field>
              <Field label="Reason"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Goodwill for late order" /></Field>
            </div>
            <div className="flex gap-2">
              <button className="btn-ghost text-red-600" onClick={() => reset(sel)}><RotateCcw className="h-4 w-4" /> Reset to 0</button>
              <button className="btn-primary ml-auto" onClick={adjust}>Apply</button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
