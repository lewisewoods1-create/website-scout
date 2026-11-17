import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';
import { useStore } from '@/context/StoreContext';
import { Spinner, useToast } from '@/components/ui';

export function LoginPage() {
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  const { session } = useAuth();
  const { store } = useStore();
  const nav = useNavigate();
  const toast = useToast();
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>(params.get('mode') === 'up' ? 'up' : 'in');
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ email: '', password: '', full_name: '', phone: '', marketing_opt_in: true });

  useEffect(() => { if (session) nav(next, { replace: true }); }, [session, next, nav]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'in') {
        const { error } = await supabase.auth.signInWithPassword({ email: f.email, password: f.password });
        if (error) throw error;
      } else if (mode === 'up') {
        const { data, error } = await supabase.auth.signUp({
          email: f.email, password: f.password,
          options: { data: { full_name: f.full_name, phone: f.phone, marketing_opt_in: f.marketing_opt_in }, emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) toast('Check your email to confirm your account');
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(f.email, { redirectTo: `${window.location.origin}/account` });
        if (error) throw error;
        toast('Password reset link sent');
        setMode('in');
      }
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-sm py-12">
      <h1 className="text-2xl font-extrabold tracking-tight">
        {mode === 'in' ? 'Welcome back' : mode === 'up' ? `Join ${store?.name ?? 'us'}` : 'Reset password'}
      </h1>
      {mode === 'up' && store?.points_enabled && (
        <p className="mt-1 text-sm text-stone-600">Earn {store.points_per_pound} point per £1 on every order and swap them for money off.</p>
      )}
      <form onSubmit={submit} className="mt-6 space-y-3">
        {mode === 'up' && (
          <>
            <input className="input" placeholder="Full name" required value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} autoComplete="name" />
            <input className="input" placeholder="Mobile number" type="tel" required value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" />
          </>
        )}
        <input className="input" placeholder="Email" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="email" />
        {mode !== 'reset' && (
          <input className="input" placeholder="Password" type="password" required minLength={8} value={f.password}
            onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
        )}
        {mode === 'up' && (
          <label className="flex items-center gap-2 text-sm text-stone-600">
            <input type="checkbox" checked={f.marketing_opt_in} onChange={(e) => setF({ ...f, marketing_opt_in: e.target.checked })} />
            Send me offers and double-points days
          </label>
        )}
        <button className="btn-primary w-full py-3" disabled={busy}>
          {busy ? <Spinner className="h-4 w-4 text-current" /> : mode === 'in' ? 'Sign in' : mode === 'up' ? 'Create account' : 'Send reset link'}
        </button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        {mode === 'in'
          ? <><button className="font-semibold text-brand" onClick={() => setMode('up')}>Create an account</button><button className="text-stone-500" onClick={() => setMode('reset')}>Forgot password?</button></>
          : <button className="font-semibold text-brand" onClick={() => setMode('in')}>I already have an account</button>}
      </div>
    </div>
  );
}
