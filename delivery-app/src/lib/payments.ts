import { supabase } from './supabase';

/** Creates a Stripe Checkout session for a pending card order and redirects to it. */
export async function startCardPayment(orderId: string) {
  const { data, error } = await supabase.functions.invoke('create-checkout', {
    body: { order_id: orderId, return_url: `${window.location.origin}/orders/${orderId}` },
  });
  if (error || !data?.url) throw new Error(data?.error ?? error?.message ?? 'Could not start payment');
  window.location.href = data.url;
}
