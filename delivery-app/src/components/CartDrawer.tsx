import { useNavigate } from 'react-router-dom';
import { Minus, Plus, ShoppingBag, X } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useStore } from '@/context/StoreContext';
import { money } from '@/lib/format';

export function CartDrawer() {
  const cart = useCart();
  const { store } = useStore();
  const nav = useNavigate();
  if (!cart.open) return null;

  const short = store ? Math.max(store.min_order_pence - cart.subtotal, 0) : 0;
  const freeIn = store?.free_delivery_threshold_pence ? store.free_delivery_threshold_pence - cart.subtotal : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={() => cart.setOpen(false)}>
      <aside className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-5 py-4">
          <h2 className="text-lg font-bold">Your basket</h2>
          <button className="btn-ghost btn-sm" onClick={() => cart.setOpen(false)} aria-label="Close"><X className="h-4 w-4" /></button>
        </div>

        {cart.lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-stone-400">
            <ShoppingBag className="h-10 w-10" />
            <p className="text-sm">Nothing here yet</p>
          </div>
        ) : (
          <ul className="flex-1 divide-y overflow-y-auto px-5">
            {cart.lines.map((l) => (
              <li key={l.product_id} className="flex items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{l.name}</p>
                  <p className="text-sm text-stone-500">{money(l.price_pence * l.quantity)}</p>
                </div>
                <div className="flex items-center gap-1 rounded-xl ring-1 ring-stone-200">
                  <button className="p-2" onClick={() => cart.setQty(l.product_id, l.quantity - 1)} aria-label="Less"><Minus className="h-3.5 w-3.5" /></button>
                  <span className="w-6 text-center text-sm font-semibold">{l.quantity}</span>
                  <button className="p-2" onClick={() => cart.setQty(l.product_id, l.quantity + 1)} aria-label="More"><Plus className="h-3.5 w-3.5" /></button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {cart.lines.length > 0 && (
          <div className="space-y-3 border-t p-5">
            {freeIn !== null && freeIn > 0 && (
              <p className="rounded-xl bg-brand/10 px-3 py-2 text-xs font-medium text-stone-700">
                Add {money(freeIn)} more for free delivery
              </p>
            )}
            <div className="flex justify-between font-semibold">
              <span>Subtotal</span><span>{money(cart.subtotal)}</span>
            </div>
            <button className="btn-primary w-full py-3" disabled={short > 0}
              onClick={() => { cart.setOpen(false); nav('/checkout'); }}>
              {short > 0 ? `Add ${money(short)} to reach the minimum` : 'Go to checkout'}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
