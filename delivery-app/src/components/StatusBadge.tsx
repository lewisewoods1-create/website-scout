import { statusLabel } from '@/lib/format';
import type { Fulfilment, OrderStatus } from '@/lib/types';

const tone: Record<OrderStatus, string> = {
  pending_payment: 'bg-stone-100 text-stone-600',
  placed: 'bg-amber-100 text-amber-800',
  accepted: 'bg-sky-100 text-sky-800',
  preparing: 'bg-indigo-100 text-indigo-800',
  out_for_delivery: 'bg-violet-100 text-violet-800',
  completed: 'bg-emerald-100 text-emerald-800',
  cancelled: 'bg-red-100 text-red-700',
};

export const StatusBadge = ({ status, fulfilment }: { status: OrderStatus; fulfilment: Fulfilment }) => (
  <span className={`chip ${tone[status]}`}>{statusLabel(status, fulfilment)}</span>
);
