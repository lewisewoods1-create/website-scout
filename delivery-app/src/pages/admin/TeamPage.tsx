import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import type { Profile, Role } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/components/ui';
import { PageHeader } from './AdminLayout';

const ROLE_INFO: Record<Role, string> = {
  customer: 'Orders and earns points',
  driver: 'Sees deliveries assigned to them, marks them out and delivered',
  staff: 'Runs the order board, menu stock and customer points',
  owner: 'Everything, including settings, team and resetting all points',
  platform: 'Platform admin (you): fees and payouts',
};

export function TeamPage() {
  const { profile: me } = useAuth();
  const toast = useToast();
  const [team, setTeam] = useState<Profile[]>([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('driver');

  const load = useCallback(async () => {
    const { data } = await supabase.from('profiles').select('*').neq('role', 'customer').order('role');
    setTeam((data ?? []) as Profile[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  const setUserRole = async (id: string, r: Role) => {
    const { error } = await supabase.rpc('set_user_role', { p_user_id: id, p_role: r });
    if (error) return toast(error.message, 'error');
    toast('Updated');
    load();
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data } = await supabase.from('profiles').select('id').ilike('email', email.trim()).maybeSingle();
    if (!data) return toast('No account with that email. Ask them to sign up on the shop first.', 'error');
    await setUserRole(data.id, role);
    setEmail('');
  };

  const grantable: Role[] = me?.role === 'platform' ? ['customer', 'driver', 'staff', 'owner'] : ['customer', 'driver', 'staff'];

  return (
    <>
      <PageHeader title="Team & drivers" sub="Staff and drivers sign up like customers, then you give them a role here." />
      <form onSubmit={add} className="card mb-6 flex flex-wrap items-end gap-3 p-4">
        <label className="min-w-[220px] flex-1"><span className="label">Their account email</span>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="driver@example.com" />
        </label>
        <label><span className="label">Role</span>
          <select className="input" value={role} onChange={(e) => setRole(e.target.value as Role)}>
            {grantable.filter((r) => r !== 'customer').map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <button className="btn-primary">Add to team</button>
        <p className="w-full text-xs text-stone-500">{ROLE_INFO[role]}</p>
      </form>

      <div className="card divide-y">
        {team.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{p.full_name ?? p.email} {p.id === me?.id && <span className="text-xs text-stone-400">(you)</span>}</p>
              <p className="text-xs text-stone-500">{p.email} · {p.phone}</p>
            </div>
            {p.role === 'platform' || p.id === me?.id || (p.role === 'owner' && me?.role !== 'platform') ? (
              <span className="chip bg-stone-100 text-stone-600">{p.role}</span>
            ) : (
              <select className="input w-36 py-2" value={p.role} onChange={(e) => setUserRole(p.id, e.target.value as Role)}>
                {grantable.map((r) => <option key={r} value={r}>{r === 'customer' ? 'remove (customer)' : r}</option>)}
              </select>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
