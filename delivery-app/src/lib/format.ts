import type { Fulfilment, OrderStatus } from './types';

const gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
export const money = (pence: number) => gbp.format((pence ?? 0) / 100);

/** "12.50" -> 1250. Accepts "£12.50", "12", "12.5". */
export const toPence = (v: string) => Math.round(parseFloat(v.replace(/[^0-9.]/g, '') || '0') * 100);
export const fromPence = (p: number | null | undefined) => (p == null ? '' : (p / 100).toFixed(2));

export function statusLabel(s: OrderStatus, f: Fulfilment) {
  switch (s) {
    case 'pending_payment': return 'Awaiting payment';
    case 'placed': return 'Order received';
    case 'accepted': return 'Accepted';
    case 'preparing': return 'Being prepared';
    case 'out_for_delivery': return f === 'delivery' ? 'Out for delivery' : 'Ready to collect';
    case 'completed': return f === 'delivery' ? 'Delivered' : 'Collected';
    case 'cancelled': return 'Cancelled';
  }
}

export const timeAgo = (iso: string) => {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const h = Math.floor(mins / 60);
  if (h < 24) return `${h}h ${mins % 60}m ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

export const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Hex colour -> "r g b" for CSS vars, plus a readable foreground. */
export function brandVars(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = parseInt(m ? m[1] : '0f766e', 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return { brand: `${r} ${g} ${b}`, fg: lum > 0.6 ? '17 24 39' : '255 255 255' };
}
