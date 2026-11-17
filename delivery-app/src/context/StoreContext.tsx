import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { brandVars } from '@/lib/format';
import type { StoreSettings } from '@/lib/types';

interface StoreState {
  store: StoreSettings | null;
  isOpen: boolean;
  reload: () => Promise<void>;
}

const Ctx = createContext<StoreState | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [store, setStore] = useState<StoreSettings | null>(null);
  const [isOpen, setIsOpen] = useState(true);

  const reload = useCallback(async () => {
    const [{ data }, { data: open }] = await Promise.all([
      supabase.from('store_settings').select('*').eq('id', 1).single(),
      supabase.rpc('store_is_open'),
    ]);
    if (data) setStore(data as StoreSettings);
    setIsOpen(Boolean(open));
  }, []);

  useEffect(() => { reload(); }, [reload]);

  // Apply branding as CSS variables so Tailwind's `brand` colour follows the owner's choice.
  useEffect(() => {
    if (!store) return;
    const v = brandVars(store.primary_color);
    document.documentElement.style.setProperty('--brand', v.brand);
    document.documentElement.style.setProperty('--brand-fg', v.fg);
    document.title = store.name;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', store.primary_color);
  }, [store]);

  return <Ctx.Provider value={{ store, isOpen, reload }}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore outside StoreProvider');
  return v;
}
