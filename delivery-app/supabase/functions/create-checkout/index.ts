// Creates a Stripe Checkout session for a pending card order.
//
// Uses a *direct charge* on the store's connected Stripe account, with your cut
// taken as `application_fee_amount`. The store is the merchant of record, pays
// Stripe's processing fee, and your fee lands in your platform balance
// automatically. No invoicing, no chasing.
import { corsHeaders, json } from '../_shared/cors.ts';
import { admin, getCaller, stripe } from '../_shared/clients.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const caller = await getCaller(req);
    if (!caller) return json({ error: 'Sign in first' }, 401);

    const { order_id, return_url } = await req.json();
    const { data: order, error } = await admin
      .from('orders')
      .select('*, order_items(*)')
      .eq('id', order_id)
      .single();
    if (error || !order) return json({ error: 'Order not found' }, 404);
    if (order.customer_id !== caller.id) return json({ error: 'Not your order' }, 403);
    if (order.status !== 'pending_payment') return json({ error: 'Order is not awaiting payment' }, 409);

    const { data: platform } = await admin.from('platform_settings').select('*').eq('id', 1).single();
    const account = platform?.stripe_connected_account_id;
    if (!account) return json({ error: 'Card payments are not set up yet' }, 503);

    const { data: store } = await admin.from('store_settings').select('name').eq('id', 1).single();

    // Charge the server-computed total as one line. Itemising on Stripe's page
    // would mean re-deriving discounts there; the itemised receipt lives in-app.
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'payment',
        customer_email: caller.email ?? undefined,
        client_reference_id: order.id,
        metadata: { order_id: order.id },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: 'gbp',
              unit_amount: order.total_pence,
              product_data: {
                name: `${store?.name ?? 'Order'} #${order.order_number}`,
                description: order.order_items
                  .map((i: { quantity: number; name: string }) => `${i.quantity}× ${i.name}`)
                  .join(', ')
                  .slice(0, 500),
              },
            },
          },
        ],
        payment_intent_data: {
          application_fee_amount: order.platform_fee_pence,
          metadata: { order_id: order.id },
        },
        success_url: `${return_url}?paid=1`,
        cancel_url: `${return_url}?cancelled=1`,
        expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      },
      { stripeAccount: account, idempotencyKey: `checkout-${order.id}-${order.updated_at}` },
    );

    await admin.from('orders').update({ stripe_session_id: session.id }).eq('id', order.id);
    return json({ url: session.url });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});
