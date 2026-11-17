import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Product } from '@/lib/types';

export interface CartLine {
  product_id: string;
  name: string;
  price_pence: number; // display only; server re-prices
  quantity: number;
}

interface CartState {
  lines: CartLine[];
  count: number;
  subtotal: number;
  add: (p: Product) => void;
  setQty: (productId: string, qty: number) => void;
  clear: () => void;
  open: boolean;
  setOpen: (v: boolean) => void;
}

const KEY = 'cart:v1';
const Ctx = createContext<CartState | null>(null);

function load(): CartLine[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(load);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(lines)); } catch { /* private mode */ }
  }, [lines]);

  const value = useMemo<CartState>(() => ({
    lines,
    open,
    setOpen,
    count: lines.reduce((n, l) => n + l.quantity, 0),
    subtotal: lines.reduce((n, l) => n + l.quantity * l.price_pence, 0),
    add: (p) =>
      setLines((ls) => {
        const hit = ls.find((l) => l.product_id === p.id);
        if (hit) return ls.map((l) => (l.product_id === p.id ? { ...l, quantity: Math.min(l.quantity + 1, 99) } : l));
        return [...ls, { product_id: p.id, name: p.name, price_pence: p.price_pence, quantity: 1 }];
      }),
    setQty: (id, qty) =>
      setLines((ls) => (qty <= 0 ? ls.filter((l) => l.product_id !== id) : ls.map((l) => (l.product_id === id ? { ...l, quantity: Math.min(qty, 99) } : l)))),
    clear: () => setLines([]),
  }), [lines, open]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useCart outside CartProvider');
  return v;
}
