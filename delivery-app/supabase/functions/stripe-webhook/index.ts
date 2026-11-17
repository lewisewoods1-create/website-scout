// Stripe -> app. Register this URL as a **Connect** webhook endpoint in the
// platform's Stripe dashboard ("Events on connected accounts") for:
//   checkout.session.completed
// Deploy with --no-verify-jwt (Stripe doesn't send a Supabase JWT).
import { admin, stripe } from '../_shared/clients.ts';

const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';

Deno.serve(async (req) => {
  const sig = req.headers.get('stripe-signature');
  if (!sig) return new Response('missing signature', { status: 400 });

  let event;
  try {
    event = await stripe.webhooks.constructEventAsync(await req.text(), sig, secret);
  } catch (e) {
    return new Response(`bad signature: ${(e as Error).message}`, { status: 400 });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object;
    const orderId = session.metadata?.order_id ?? session.client_reference_id;
    if (orderId && session.payment_status === 'paid') {
      const { error } = await admin.rpc('mark_order_paid', { p_order_id: orderId, p_session_id: session.id });
      if (error) {
        console.error(error);
        return new Response('db error', { status: 500 }); // Stripe will retry
      }
    }
  }

  return new Response('ok');
});
